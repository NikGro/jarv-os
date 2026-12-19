import { requestJson, withQuery } from './http.js';
import { htmlToText, mailLine, rfc822 } from './mail.js';
import type {
  CalendarEvent,
  CalendarService,
  MailService,
  MailSummary,
  ProviderClient,
  Reminder,
  TasksService,
} from './types.js';
import { withReminderNews } from './reminders.js';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const CALENDAR = 'https://www.googleapis.com/calendar/v3';
const TASKS = 'https://tasks.googleapis.com/tasks/v1';
/** So viele neue Einträge holt ein Abholen höchstens. */
const NEWS_LIMIT = 20;

type Token = () => Promise<string>;

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
  headers?: { name: string; value: string }[];
}

interface GmailMessage {
  id: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: GmailPart;
}

interface GoogleEvent {
  id: string;
  summary?: string;
  location?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

interface GoogleCalendar {
  id: string;
  primary?: boolean;
  selected?: boolean;
}

interface GoogleTask {
  id: string;
  title?: string;
  notes?: string;
  due?: string;
}

function header(message: GmailMessage, name: string): string {
  return (
    message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? ''
  );
}

function decode(data: string): string {
  return Buffer.from(data, 'base64url').toString('utf8');
}

/** Der lesbare Text einer Mail: Klartext, sonst HTML ohne Auszeichnung. */
function bodyOf(part: GmailPart | undefined): string {
  if (!part) return '';
  const all: GmailPart[] = [];
  const walk = (p: GmailPart) => {
    all.push(p);
    p.parts?.forEach(walk);
  };
  walk(part);
  const plain = all.find((p) => p.mimeType === 'text/plain' && p.body?.data);
  if (plain?.body?.data) return decode(plain.body.data);
  const html = all.find((p) => p.mimeType === 'text/html' && p.body?.data);
  return html?.body?.data ? htmlToText(decode(html.body.data)) : '';
}

function summary(message: GmailMessage): MailSummary {
  return {
    id: message.id,
    from: header(message, 'From'),
    subject: header(message, 'Subject'),
    date: new Date(Number(message.internalDate ?? 0)).toISOString(),
    snippet: message.snippet ?? '',
    unread: message.labelIds?.includes('UNREAD') ?? false,
  };
}

function gmail(token: Token): MailService {
  const metadata = async (id: string) =>
    requestJson<GmailMessage>(
      withQuery(`${GMAIL}/messages/${id}`, { format: 'metadata' }) +
        '&metadataHeaders=From&metadataHeaders=Subject',
      { token: await token() },
    );
  const latest = async (query: string, limit: number) => {
    const { messages = [] } = await requestJson<{ messages?: { id: string }[] }>(
      withQuery(`${GMAIL}/messages`, { q: query || 'in:inbox', maxResults: limit }),
      { token: await token() },
    );
    return Promise.all(messages.map((m) => metadata(m.id)));
  };
  return {
    async search(query, limit) {
      return (await latest(query, limit)).map(summary);
    },
    async read(id) {
      const message = await requestJson<GmailMessage>(
        withQuery(`${GMAIL}/messages/${id}`, { format: 'full' }),
        { token: await token() },
      );
      return { ...summary(message), to: header(message, 'To'), body: bodyOf(message.payload) };
    },
    async draft(draft) {
      const { id } = await requestJson<{ id: string }>(`${GMAIL}/drafts`, {
        method: 'POST',
        token: await token(),
        body: { message: { raw: Buffer.from(rfc822(draft)).toString('base64url') } },
      });
      return id;
    },
    async news(cursor) {
      const messages = await latest('in:inbox', NEWS_LIMIT);
      const since = Number(cursor ?? 0);
      const newest = Math.max(since, ...messages.map((m) => Number(m.internalDate ?? 0)));
      const lines = cursor
        ? messages
            .filter((m) => Number(m.internalDate ?? 0) > since)
            .map((m) => mailLine(summary(m)))
        : [];
      return { lines, cursor: String(newest) };
    },
  };
}

function toEvent(event: GoogleEvent): CalendarEvent {
  const allDay = Boolean(event.start?.date);
  return {
    id: event.id,
    title: event.summary ?? '',
    start: event.start?.dateTime ?? event.start?.date ?? '',
    end: event.end?.dateTime ?? event.end?.date ?? '',
    allDay,
    location: event.location ?? '',
    notes: event.description ?? '',
  };
}

/**
 * Die Kalender, die die Person in Google Kalender eingeblendet hat. Fehlt einer Verbindung
 * aus der Zeit vor der Kalenderliste die Berechtigung, bleibt es beim Hauptkalender.
 */
async function calendarIds(token: Token): Promise<string[]> {
  try {
    const { items = [] } = await requestJson<{ items?: GoogleCalendar[] }>(
      withQuery(`${CALENDAR}/users/me/calendarList`, { minAccessRole: 'reader' }),
      { token: await token() },
    );
    const shown = items.filter((c) => c.selected === true || c.primary === true).map((c) => c.id);
    return shown.length > 0 ? shown : ['primary'];
  } catch {
    return ['primary'];
  }
}

const eventsOf = (id: string) => `${CALENDAR}/calendars/${encodeURIComponent(id)}/events`;

function calendar(token: Token, now: () => Date): CalendarService {
  /** Fragt alle eingeblendeten Kalender ab und legt die Termine zusammen. */
  const across = async (query: Record<string, string | number>) => {
    const found = await Promise.all(
      (await calendarIds(token)).map(async (id) => {
        const { items = [] } = await requestJson<{ items?: GoogleEvent[] }>(
          withQuery(eventsOf(id), query),
          { token: await token() },
        );
        return items.map(toEvent);
      }),
    );
    return found.flat();
  };
  return {
    async list(from, to) {
      const events = await across({
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: 100,
      });
      return events.sort((a, b) => a.start.localeCompare(b.start));
    },
    async create(event) {
      const at = (value: string) =>
        event.allDay ? { date: value.slice(0, 10) } : { dateTime: value };
      const created = await requestJson<GoogleEvent>(eventsOf('primary'), {
        method: 'POST',
        token: await token(),
        body: {
          summary: event.title,
          location: event.location || undefined,
          description: event.notes || undefined,
          start: at(event.start),
          end: at(event.end),
        },
      });
      return toEvent(created);
    },
    async news(cursor) {
      const at = now().toISOString();
      if (!cursor) return { lines: [], cursor: at };
      const events = await across({
        updatedMin: cursor,
        singleEvents: 'true',
        showDeleted: 'false',
        maxResults: NEWS_LIMIT,
      });
      const lines = events.map((e) => `New or changed event: "${e.title}" at ${e.start}`);
      return { lines, cursor: at };
    },
  };
}

function tasks(token: Token): TasksService {
  return withReminderNews({
    async list() {
      const { items: lists = [] } = await requestJson<{ items?: { id: string; title: string }[] }>(
        `${TASKS}/users/@me/lists`,
        { token: await token() },
      );
      const all = await Promise.all(
        lists.map(async (list) => {
          const { items = [] } = await requestJson<{ items?: GoogleTask[] }>(
            withQuery(`${TASKS}/lists/${list.id}/tasks`, {
              showCompleted: 'false',
              maxResults: 100,
            }),
            { token: await token() },
          );
          return items.map((task): Reminder => ({
            id: `${list.id}/${task.id}`,
            title: task.title ?? '',
            notes: task.notes ?? '',
            due: task.due?.slice(0, 10) ?? null,
            list: list.title,
          }));
        }),
      );
      return all.flat();
    },
    async create({ title, notes, due }) {
      const task = await requestJson<GoogleTask>(`${TASKS}/lists/@default/tasks`, {
        method: 'POST',
        token: await token(),
        body: { title, notes: notes || undefined, due: due ? `${due}T00:00:00.000Z` : undefined },
      });
      return { id: `@default/${task.id}`, title, notes, due, list: '' };
    },
    async complete(id) {
      const [list, task] = id.split('/');
      await requestJson(`${TASKS}/lists/${list ?? '@default'}/tasks/${task ?? ''}`, {
        method: 'PATCH',
        token: await token(),
        body: { status: 'completed' },
      });
    },
  });
}

/** Ein Google-Konto: Gmail, die eingeblendeten Kalender und Google Tasks. */
export function googleClient(token: Token, now: () => Date = () => new Date()): ProviderClient {
  return { mail: gmail(token), calendar: calendar(token, now), tasks: tasks(token) };
}

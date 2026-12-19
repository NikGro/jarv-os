import { ConnectorError, requestJson, withQuery } from './http.js';
import { htmlToText, mailLine } from './mail.js';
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

const GRAPH = 'https://graph.microsoft.com/v1.0/me';
const NEWS_LIMIT = 20;
const MAIL_FIELDS = 'id,from,subject,receivedDateTime,bodyPreview,isRead';
/** Graph liefert Zeiten auf Wunsch in UTC, ohne Zonenangabe. */
const UTC = { prefer: 'outlook.timezone="UTC"' };

type Token = () => Promise<string>;

interface GraphMessage {
  id: string;
  subject?: string;
  receivedDateTime?: string;
  bodyPreview?: string;
  isRead?: boolean;
  from?: { emailAddress?: { name?: string; address?: string } };
  toRecipients?: { emailAddress?: { address?: string } }[];
  body?: { contentType?: string; content?: string };
}

interface GraphEvent {
  id: string;
  subject?: string;
  isAllDay?: boolean;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  location?: { displayName?: string };
  bodyPreview?: string;
}

interface GraphTaskList {
  id: string;
  displayName?: string;
  wellknownListName?: string;
}

interface GraphTask {
  id: string;
  title?: string;
  body?: { content?: string };
  dueDateTime?: { dateTime?: string };
}

function summary(message: GraphMessage): MailSummary {
  const sender = message.from?.emailAddress;
  return {
    id: message.id,
    from: sender?.name ? `${sender.name} <${sender.address ?? ''}>` : (sender?.address ?? ''),
    subject: message.subject ?? '',
    date: message.receivedDateTime ?? '',
    snippet: message.bodyPreview ?? '',
    unread: message.isRead === false,
  };
}

/** Eine Zeit aus Graph (UTC ohne Zone) als ISO; ganztägige als Datum. */
function graphTime(value: string | undefined, allDay: boolean): string {
  if (!value) return '';
  return allDay ? value.slice(0, 10) : new Date(`${value.replace(/\.\d+$/, '')}Z`).toISOString();
}

function toEvent(event: GraphEvent): CalendarEvent {
  const allDay = event.isAllDay ?? false;
  return {
    id: event.id,
    title: event.subject ?? '',
    start: graphTime(event.start?.dateTime, allDay),
    end: graphTime(event.end?.dateTime, allDay),
    allDay,
    location: event.location?.displayName ?? '',
    notes: event.bodyPreview ?? '',
  };
}

function mail(token: Token, now: () => Date): MailService {
  const inbox = async (filter?: string, limit = NEWS_LIMIT) => {
    const { value = [] } = await requestJson<{ value?: GraphMessage[] }>(
      withQuery(`${GRAPH}/mailFolders/inbox/messages`, {
        $select: MAIL_FIELDS,
        $orderby: 'receivedDateTime desc',
        $top: limit,
        $filter: filter,
      }),
      { token: await token() },
    );
    return value;
  };
  return {
    async search(query, limit) {
      if (!query) return (await inbox(undefined, limit)).map(summary);
      const { value = [] } = await requestJson<{ value?: GraphMessage[] }>(
        withQuery(`${GRAPH}/messages`, {
          $search: `"${query.replaceAll('"', '')}"`,
          $select: MAIL_FIELDS,
          $top: limit,
        }),
        { token: await token() },
      );
      return value.map(summary);
    },
    async read(id) {
      const message = await requestJson<GraphMessage>(
        withQuery(`${GRAPH}/messages/${id}`, { $select: `${MAIL_FIELDS},toRecipients,body` }),
        { token: await token(), headers: { prefer: 'outlook.body-content-type="text"' } },
      );
      const content = message.body?.content ?? '';
      return {
        ...summary(message),
        to: (message.toRecipients ?? []).map((r) => r.emailAddress?.address ?? '').join(', '),
        body: message.body?.contentType === 'html' ? htmlToText(content) : content,
      };
    },
    async draft({ to, subject, body }) {
      const { id } = await requestJson<{ id: string }>(`${GRAPH}/messages`, {
        method: 'POST',
        token: await token(),
        body: {
          subject,
          body: { contentType: 'Text', content: body },
          toRecipients: to
            .split(',')
            .map((address) => address.trim())
            .filter(Boolean)
            .map((address) => ({ emailAddress: { address } })),
        },
      });
      return id;
    },
    async news(cursor) {
      const messages = await inbox(cursor ? `receivedDateTime gt ${cursor}` : undefined);
      const newest = messages[0]?.receivedDateTime ?? cursor ?? now().toISOString();
      return { lines: cursor ? messages.map((m) => mailLine(summary(m))) : [], cursor: newest };
    },
  };
}

function calendar(token: Token, now: () => Date): CalendarService {
  return {
    async list(from, to) {
      const { value = [] } = await requestJson<{ value?: GraphEvent[] }>(
        withQuery(`${GRAPH}/calendarView`, {
          startDateTime: from.toISOString(),
          endDateTime: to.toISOString(),
          $orderby: 'start/dateTime',
          $top: 100,
        }),
        { token: await token(), headers: UTC },
      );
      return value.map(toEvent);
    },
    async create(event) {
      const at = (value: string) => ({
        dateTime: event.allDay ? `${value.slice(0, 10)}T00:00:00` : new Date(value).toISOString(),
        timeZone: 'UTC',
      });
      const created = await requestJson<GraphEvent>(`${GRAPH}/events`, {
        method: 'POST',
        token: await token(),
        headers: UTC,
        body: {
          subject: event.title,
          isAllDay: event.allDay,
          start: at(event.start),
          end: at(event.end),
          location: event.location ? { displayName: event.location } : undefined,
          body: event.notes ? { contentType: 'Text', content: event.notes } : undefined,
        },
      });
      return toEvent(created);
    },
    async news(cursor) {
      const at = now().toISOString();
      if (!cursor) return { lines: [], cursor: at };
      const { value = [] } = await requestJson<{ value?: GraphEvent[] }>(
        withQuery(`${GRAPH}/events`, {
          $filter: `lastModifiedDateTime gt ${cursor}`,
          $top: NEWS_LIMIT,
        }),
        { token: await token(), headers: UTC },
      );
      const lines = value
        .map(toEvent)
        .map((e) => `New or changed event: "${e.title}" at ${e.start}`);
      return { lines, cursor: at };
    },
  };
}

/**
 * Eine Aufgabe heißt nach Liste und Aufgabe; beide Teile sind für die Adresse kodiert, so
 * stört kein Zeichen der Graph-Kennungen.
 */
const taskId = (list: string, task: string) =>
  `${encodeURIComponent(list)}/${encodeURIComponent(task)}`;

/** Microsoft To Do: offene Aufgaben aus allen Listen; neue landen in der Standardliste. */
function tasks(token: Token): TasksService {
  const lists = async () =>
    (
      await requestJson<{ value?: GraphTaskList[] }>(`${GRAPH}/todo/lists`, {
        token: await token(),
      })
    ).value ?? [];
  return withReminderNews({
    async list() {
      const all = await Promise.all(
        (await lists()).map(async (list) => {
          const { value = [] } = await requestJson<{ value?: GraphTask[] }>(
            withQuery(`${GRAPH}/todo/lists/${encodeURIComponent(list.id)}/tasks`, {
              $filter: "status ne 'completed'",
              $top: 100,
            }),
            { token: await token() },
          );
          return value.map((task): Reminder => ({
            id: taskId(list.id, task.id),
            title: task.title ?? '',
            notes: task.body?.content ?? '',
            due: task.dueDateTime?.dateTime?.slice(0, 10) ?? null,
            list: list.displayName ?? '',
          }));
        }),
      );
      return all.flat();
    },
    async create({ title, notes, due }) {
      const found = await lists();
      const list = found.find((l) => l.wellknownListName === 'defaultList') ?? found[0];
      if (!list) throw new ConnectorError('Dieses Microsoft-Konto hat keine Aufgabenliste.');
      const task = await requestJson<GraphTask>(
        `${GRAPH}/todo/lists/${encodeURIComponent(list.id)}/tasks`,
        {
          method: 'POST',
          token: await token(),
          body: {
            title,
            body: notes ? { content: notes, contentType: 'text' } : undefined,
            dueDateTime: due ? { dateTime: `${due}T00:00:00`, timeZone: 'UTC' } : undefined,
          },
        },
      );
      return { id: taskId(list.id, task.id), title, notes, due, list: list.displayName ?? '' };
    },
    async complete(id) {
      const [list = '', task = ''] = id.split('/');
      await requestJson(`${GRAPH}/todo/lists/${list}/tasks/${task}`, {
        method: 'PATCH',
        token: await token(),
        body: { status: 'completed' },
      });
    },
  });
}

/** Ein Microsoft-Konto: Outlook-Mail, der Outlook-Kalender und Microsoft To Do. */
export function microsoftClient(token: Token, now: () => Date = () => new Date()): ProviderClient {
  return { mail: mail(token, now), calendar: calendar(token, now), tasks: tasks(token) };
}

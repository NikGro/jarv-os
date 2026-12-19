import { createHash, randomUUID } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { ConnectorError, request } from './http.js';
import {
  buildIcs,
  icsTime,
  parseIcs,
  prop,
  textLine,
  toIcsTime,
  type IcsComponent,
} from './ics.js';
import type {
  CalendarEvent,
  CalendarService,
  ProviderClient,
  Reminder,
  TasksService,
} from './types.js';
import { withReminderNews } from './reminders.js';

export const ICLOUD_CALDAV = 'https://caldav.icloud.com';
/** So weit schaut das Abholen nach neuen oder geänderten Terminen voraus. */
const NEWS_DAYS = 60;

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  isArray: (name) => ['response', 'propstat', 'comp'].includes(name),
});

interface Collection {
  url: string;
  name: string;
  components: string[];
}

interface Resource {
  href: string;
  etag: string;
  data: string;
}

interface DavResponse {
  href?: string;
  propstat?: { prop?: Record<string, unknown> }[];
}

function responses(xml: string): DavResponse[] {
  const parsed = parser.parse(xml) as { multistatus?: { response?: DavResponse[] } };
  return parsed.multistatus?.response ?? [];
}

function propsOf(response: DavResponse): Record<string, unknown> {
  return Object.assign({}, ...(response.propstat ?? []).map((p) => p.prop ?? {})) as Record<
    string,
    unknown
  >;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && '#text' in value) return String(value['#text']);
  return '';
}

function hrefOf(value: unknown): string {
  return value && typeof value === 'object' && 'href' in value ? text(value.href) : '';
}

const DAV = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"';

function davTime(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/**
 * Ein CalDAV-Konto bei iCloud: Kalender (VEVENT) und Erinnerungen (VTODO), angemeldet mit
 * Apple-ID und app-spezifischem Passwort.
 */
export class CalDav {
  readonly #auth: string;
  readonly #base: string;
  readonly #timeZone: () => string;
  #collections: Promise<Collection[]> | null = null;

  constructor(
    username: string,
    password: string,
    timeZone: () => string,
    base: string = ICLOUD_CALDAV,
  ) {
    this.#auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
    this.#base = base;
    this.#timeZone = timeZone;
  }

  async #dav(method: string, url: string, body: string, depth: '0' | '1'): Promise<DavResponse[]> {
    const xml = await request(new URL(url, this.#base).toString(), {
      method,
      headers: {
        authorization: this.#auth,
        depth,
        'content-type': 'application/xml; charset=utf-8',
      },
      body,
    });
    return responses(xml);
  }

  /** Findet Kalender und Erinnerungslisten des Kontos; prüft dabei die Anmeldung. */
  collections(): Promise<Collection[]> {
    this.#collections ??= this.#discover().catch((error: unknown) => {
      this.#collections = null;
      throw error;
    });
    return this.#collections;
  }

  async #discover(): Promise<Collection[]> {
    const [root] = await this.#dav(
      'PROPFIND',
      '/',
      `<d:propfind ${DAV}><d:prop><d:current-user-principal/></d:prop></d:propfind>`,
      '0',
    );
    const principal = hrefOf(propsOf(root ?? {})['current-user-principal']);
    if (!principal) throw new ConnectorError('iCloud hat kein Konto zu dieser Anmeldung genannt.');
    const [home] = await this.#dav(
      'PROPFIND',
      principal,
      `<d:propfind ${DAV}><d:prop><c:calendar-home-set/></d:prop></d:propfind>`,
      '0',
    );
    const homeUrl = hrefOf(propsOf(home ?? {})['calendar-home-set']);
    if (!homeUrl) throw new ConnectorError('iCloud hat keine Kalender zu diesem Konto genannt.');
    const found = await this.#dav(
      'PROPFIND',
      new URL(homeUrl, this.#base).toString(),
      `<d:propfind ${DAV}><d:prop><d:displayname/><d:resourcetype/><c:supported-calendar-component-set/></d:prop></d:propfind>`,
      '1',
    );
    return found.flatMap((response) => {
      const props = propsOf(response);
      const type = props.resourcetype;
      if (!type || typeof type !== 'object' || !('calendar' in type)) return [];
      const set = props['supported-calendar-component-set'] as
        { comp?: { '@_name'?: string }[] } | undefined;
      return [
        {
          url: new URL(response.href ?? '', new URL(homeUrl, this.#base)).toString(),
          name: text(props.displayname),
          components: (set?.comp ?? []).map((c) => c['@_name'] ?? ''),
        },
      ];
    });
  }

  async #of(component: 'VEVENT' | 'VTODO'): Promise<Collection[]> {
    return (await this.collections()).filter((c) => c.components.includes(component));
  }

  async #query(collection: Collection, filter: string, expand = ''): Promise<Resource[]> {
    const found = await this.#dav(
      'REPORT',
      collection.url,
      `<c:calendar-query ${DAV}><d:prop><d:getetag/><c:calendar-data>${expand}</c:calendar-data></d:prop><c:filter><c:comp-filter name="VCALENDAR">${filter}</c:comp-filter></c:filter></c:calendar-query>`,
      '1',
    );
    return found.map((response) => {
      const props = propsOf(response);
      return {
        href: new URL(response.href ?? '', collection.url).toString(),
        etag: text(props.getetag),
        data: text(props['calendar-data']),
      };
    });
  }

  async #events(from: Date, to: Date): Promise<{ resource: Resource; event: IcsComponent }[]> {
    const range = `start="${davTime(from)}" end="${davTime(to)}"`;
    const found = await Promise.all(
      (await this.#of('VEVENT')).map((collection) =>
        this.#query(
          collection,
          `<c:comp-filter name="VEVENT"><c:time-range ${range}/></c:comp-filter>`,
          `<c:expand ${range}/>`,
        ),
      ),
    );
    return found.flat().flatMap((resource) =>
      parseIcs(resource.data)
        .filter((c) => c.type === 'VEVENT')
        .map((event) => ({ resource, event })),
    );
  }

  #toEvent(href: string, event: IcsComponent): CalendarEvent {
    const zone = this.#timeZone();
    const start = icsTime(event, 'DTSTART', zone);
    const end = icsTime(event, 'DTEND', zone) ?? start;
    return {
      id: href,
      title: prop(event, 'SUMMARY'),
      start: start?.value ?? '',
      end: end?.value ?? '',
      allDay: start?.allDay ?? false,
      location: prop(event, 'LOCATION'),
      notes: prop(event, 'DESCRIPTION'),
    };
  }

  async #put(url: string, body: string, condition: Record<string, string>): Promise<void> {
    await request(url, {
      method: 'PUT',
      headers: {
        authorization: this.#auth,
        'content-type': 'text/calendar; charset=utf-8',
        ...condition,
      },
      body,
    });
  }

  calendar(now: () => Date): CalendarService {
    return {
      list: async (from, to) =>
        (await this.#events(from, to))
          .map(({ resource, event }) => this.#toEvent(resource.href, event))
          .sort((a, b) => a.start.localeCompare(b.start)),
      create: async (event) => {
        const [target] = await this.#of('VEVENT');
        if (!target) throw new ConnectorError('Dieses iCloud-Konto hat keinen Kalender.');
        const uid = randomUUID();
        const url = new URL(`${uid}.ics`, target.url).toString();
        await this.#put(
          url,
          buildIcs('VEVENT', [
            `UID:${uid}`,
            `DTSTAMP${toIcsTime(now().toISOString(), false)}`,
            `DTSTART${toIcsTime(event.start, event.allDay)}`,
            `DTEND${toIcsTime(event.end, event.allDay)}`,
            textLine('SUMMARY', event.title),
            ...(event.location ? [textLine('LOCATION', event.location)] : []),
            ...(event.notes ? [textLine('DESCRIPTION', event.notes)] : []),
          ]),
          { 'if-none-match': '*' },
        );
        return { id: url, ...event };
      },
      news: async (cursor) => {
        const from = now();
        const to = new Date(from.getTime() + NEWS_DAYS * 86_400_000);
        const seen = new Set(cursor ? cursor.split(',') : []);
        const lines: string[] = [];
        const marks = new Set<string>();
        for (const { resource, event } of await this.#events(from, to)) {
          const mark = createHash('sha1')
            .update(`${resource.href}|${resource.etag}`)
            .digest('hex')
            .slice(0, 10);
          if (marks.has(mark)) continue;
          marks.add(mark);
          if (cursor && !seen.has(mark)) {
            const { title, start } = this.#toEvent(resource.href, event);
            lines.push(`New or changed event: "${title}" at ${start}`);
          }
        }
        return { lines, cursor: [...marks].join(',') };
      },
    };
  }

  tasks(now: () => Date): TasksService {
    const todos = async () => {
      const found = await Promise.all(
        (await this.#of('VTODO')).map(async (collection) =>
          (await this.#query(collection, '<c:comp-filter name="VTODO"/>')).flatMap((resource) =>
            parseIcs(resource.data)
              .filter((c) => c.type === 'VTODO')
              .map((todo) => ({ resource, todo, list: collection.name })),
          ),
        ),
      );
      return found.flat();
    };
    return withReminderNews({
      list: async () =>
        (await todos())
          .filter(({ todo }) => prop(todo, 'STATUS') !== 'COMPLETED' && !prop(todo, 'COMPLETED'))
          .map(({ resource, todo, list }): Reminder => ({
            id: resource.href,
            title: prop(todo, 'SUMMARY'),
            notes: prop(todo, 'DESCRIPTION'),
            due: icsTime(todo, 'DUE', this.#timeZone())?.value.slice(0, 10) ?? null,
            list,
          })),
      create: async ({ title, notes, due }) => {
        const [target] = await this.#of('VTODO');
        if (!target) throw new ConnectorError('Dieses iCloud-Konto hat keine Erinnerungsliste.');
        const uid = randomUUID();
        const url = new URL(`${uid}.ics`, target.url).toString();
        await this.#put(
          url,
          buildIcs('VTODO', [
            `UID:${uid}`,
            `DTSTAMP${toIcsTime(now().toISOString(), false)}`,
            textLine('SUMMARY', title),
            ...(notes ? [textLine('DESCRIPTION', notes)] : []),
            ...(due ? [`DUE${toIcsTime(due, true)}`] : []),
          ]),
          { 'if-none-match': '*' },
        );
        return { id: url, title, notes, due, list: target.name };
      },
      complete: async (id) => {
        const found = (await todos()).find(({ resource }) => resource.href === id);
        if (!found) throw new ConnectorError('Diese Erinnerung gibt es nicht mehr.');
        const stamp = toIcsTime(now().toISOString(), false);
        const body = found.resource.data
          .replace(/\r?\nSTATUS:[^\r\n]*/g, '')
          .replace(/\r?\nEND:VTODO/, `\r\nSTATUS:COMPLETED\r\nCOMPLETED${stamp}\r\nEND:VTODO`);
        await this.#put(id, body, found.resource.etag ? { 'if-match': found.resource.etag } : {});
      },
    });
  }
}

/** Ein iCloud-Konto: Kalender und Erinnerungen. */
export function icloudClient(
  username: string,
  password: string,
  timeZone: () => string,
  now: () => Date = () => new Date(),
): ProviderClient & { verify: () => Promise<void> } {
  const dav = new CalDav(username, password, timeZone);
  return {
    calendar: dav.calendar(now),
    tasks: dav.tasks(now),
    verify: async () => {
      await dav.collections();
    },
  };
}

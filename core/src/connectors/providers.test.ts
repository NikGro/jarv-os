import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch } from '../fake-fetch.js';
import { googleClient } from './google.js';
import { icloudClient } from './icloud.js';
import { microsoftClient } from './microsoft.js';

const token = () => Promise.resolve('zugang');
const now = () => new Date('2026-06-01T10:00:00Z');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Google', () => {
  const message = (id: string, at: number) => ({
    id,
    internalDate: String(at),
    snippet: `Inhalt ${id}`,
    labelIds: ['UNREAD'],
    payload: {
      headers: [
        { name: 'From', value: 'Ben <ben@example.org>' },
        { name: 'Subject', value: `Betreff ${id}` },
      ],
    },
  });

  it('meldet beim ersten Abholen nichts und danach nur neuere Mails', async () => {
    let inbox = [message('a', 1000)];
    const seen = fakeFetch(({ url }) => {
      if (url.includes('/messages?'))
        return { body: { messages: inbox.map(({ id }) => ({ id })) } };
      const id = /messages\/(\w+)\?/.exec(url)?.[1];
      const found = inbox.find((m) => m.id === id);
      return found ? { body: found } : undefined;
    });
    const mail = googleClient(token, now).mail;
    if (!mail) throw new Error('fehlt');
    const first = await mail.news(null);
    expect(first).toEqual({ lines: [], cursor: '1000' });
    inbox = [message('b', 2000), ...inbox];
    const second = await mail.news(first.cursor);
    expect(second.cursor).toBe('2000');
    expect(second.lines).toEqual(['New mail from Ben <ben@example.org>: "Betreff b" — Inhalt b']);
    expect(seen[0]?.headers.authorization).toBe('Bearer zugang');
  });

  it('legt Entwürfe an, ohne zu senden', async () => {
    const seen = fakeFetch(({ url, method }) =>
      method === 'POST' && url.endsWith('/drafts') ? { body: { id: 'd1' } } : undefined,
    );
    const mail = googleClient(token, now).mail;
    expect(await mail?.draft({ to: 'a@example.org', subject: 'Hallo', body: 'Text' })).toBe('d1');
    expect(seen.some((r) => r.url.includes('/send'))).toBe(false);
  });

  it('liest Erinnerungen aus allen Listen und hakt sie ab', async () => {
    const seen = fakeFetch(({ url, method }) => {
      if (url.endsWith('/users/@me/lists'))
        return { body: { items: [{ id: 'L1', title: 'Privat' }] } };
      if (url.includes('/lists/L1/tasks?'))
        return { body: { items: [{ id: 'T1', title: 'Müll', due: '2026-06-02T00:00:00.000Z' }] } };
      if (method === 'PATCH') return { body: {} };
      return undefined;
    });
    const tasks = googleClient(token, now).tasks;
    expect(await tasks?.list()).toEqual([
      { id: 'L1/T1', title: 'Müll', notes: '', due: '2026-06-02', list: 'Privat' },
    ]);
    await tasks?.complete('L1/T1');
    expect(seen.at(-1)).toMatchObject({ method: 'PATCH', body: '{"status":"completed"}' });
  });

  it('liest Termine aus allen eingeblendeten Kalendern', async () => {
    fakeFetch(({ url }) => {
      if (url.includes('/calendarList'))
        return {
          body: {
            items: [
              { id: 'anna@example.org', primary: true, selected: true },
              { id: 'familie#group@example.org', selected: true },
              { id: 'ausgeblendet', selected: false },
            ],
          },
        };
      const at = (id: string, start: string) => ({
        body: {
          items: [{ id, summary: id, start: { dateTime: start }, end: { dateTime: start } }],
        },
      });
      if (url.includes('/calendars/anna%40example.org/events'))
        return at('Arzt', '2026-06-02T09:00:00Z');
      if (url.includes('/calendars/familie%23group%40example.org/events'))
        return at('Kita', '2026-06-01T15:00:00Z');
      return undefined;
    });
    const events = await googleClient(token, now).calendar?.list(now(), now());
    expect(events?.map((e) => e.title)).toEqual(['Kita', 'Arzt']);
  });

  it('bleibt ohne Kalenderliste beim Hauptkalender', async () => {
    const seen = fakeFetch(({ url }) =>
      url.includes('/calendars/primary/events') ? { body: { items: [] } } : undefined,
    );
    expect(await googleClient(token, now).calendar?.list(now(), now())).toEqual([]);
    expect(seen.some((r) => r.url.includes('/calendars/primary/events'))).toBe(true);
  });
});

describe('Microsoft', () => {
  it('liest Termine in UTC und ganztägige als Datum', async () => {
    fakeFetch(({ url }) =>
      url.includes('/calendarView')
        ? {
            body: {
              value: [
                {
                  id: 'e1',
                  subject: 'Team',
                  start: { dateTime: '2026-06-01T12:00:00.0000000' },
                  end: { dateTime: '2026-06-01T13:00:00.0000000' },
                },
                {
                  id: 'e2',
                  subject: 'Urlaub',
                  isAllDay: true,
                  start: { dateTime: '2026-06-03T00:00:00.0000000' },
                  end: { dateTime: '2026-06-04T00:00:00.0000000' },
                },
              ],
            },
          }
        : undefined,
    );
    const events = await microsoftClient(token, now).calendar?.list(now(), now());
    expect(events?.map(({ start, allDay }) => [start, allDay])).toEqual([
      ['2026-06-01T12:00:00.000Z', false],
      ['2026-06-03', true],
    ]);
  });

  it('holt neue Mails seit dem letzten Stand', async () => {
    const seen = fakeFetch(() => ({
      body: {
        value: [
          {
            id: 'm1',
            subject: 'Rechnung',
            receivedDateTime: '2026-06-01T09:00:00Z',
            bodyPreview: 'Bitte zahlen',
            from: { emailAddress: { address: 'shop@example.org' } },
          },
        ],
      },
    }));
    const news = await microsoftClient(token, now).mail?.news('2026-06-01T08:00:00Z');
    expect(news).toEqual({
      lines: ['New mail from shop@example.org: "Rechnung" — Bitte zahlen'],
      cursor: '2026-06-01T09:00:00Z',
    });
    expect(new URL(seen[0]?.url ?? '').searchParams.get('$filter')).toBe(
      'receivedDateTime gt 2026-06-01T08:00:00Z',
    );
  });
});

describe('Microsoft To Do', () => {
  it('liest offene Aufgaben, legt neue in der Standardliste an und hakt ab', async () => {
    const seen = fakeFetch(({ url, method }) => {
      if (url.endsWith('/todo/lists'))
        return {
          body: {
            value: [
              { id: 'L1', displayName: 'Einkauf' },
              { id: 'L/2', displayName: 'Aufgaben', wellknownListName: 'defaultList' },
            ],
          },
        };
      if (method === 'POST') return { body: { id: 'T9' } };
      if (method === 'PATCH') return { body: {} };
      if (url.includes('/todo/lists/L1/tasks?'))
        return {
          body: {
            value: [{ id: 'T1', title: 'Milch', dueDateTime: { dateTime: '2026-06-02T00:00:00' } }],
          },
        };
      if (url.includes('/tasks?')) return { body: { value: [] } };
      return undefined;
    });
    const tasks = microsoftClient(token, now).tasks;
    expect(await tasks?.list()).toEqual([
      { id: 'L1/T1', title: 'Milch', notes: '', due: '2026-06-02', list: 'Einkauf' },
    ]);
    const created = await tasks?.create({ title: 'Anrufen', notes: '', due: null });
    expect(created?.id).toBe('L%2F2/T9');
    await tasks?.complete(created?.id ?? '');
    expect(seen.at(-1)).toMatchObject({ method: 'PATCH', body: '{"status":"completed"}' });
    expect(seen.at(-1)?.url).toContain('/todo/lists/L%2F2/tasks/T9');
  });
});

describe('iCloud', () => {
  const multistatus = (body: string) =>
    `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${body}</d:multistatus>`;
  const event = (summary: string) =>
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      `SUMMARY:${summary}`,
      'DTSTART:20260602T080000Z',
      'DTEND:20260602T090000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
  let events: { href: string; etag: string; summary: string }[] = [];

  const route = ({ method, url, body }: { method: string; url: string; body: string }) => {
    if (method === 'PROPFIND' && url === 'https://caldav.icloud.com/')
      return {
        body: multistatus(
          '<d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/123/principal/</d:href></d:current-user-principal></d:prop></d:propstat></d:response>',
        ),
      };
    if (method === 'PROPFIND' && url.endsWith('/123/principal/'))
      return {
        body: multistatus(
          '<d:response><d:href>/123/principal/</d:href><d:propstat><d:prop><c:calendar-home-set><d:href>https://p01-caldav.icloud.com/123/calendars/</d:href></c:calendar-home-set></d:prop></d:propstat></d:response>',
        ),
      };
    if (method === 'PROPFIND' && url.endsWith('/123/calendars/'))
      return {
        body: multistatus(
          '<d:response><d:href>/123/calendars/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>' +
            '<d:response><d:href>/123/calendars/home/</d:href><d:propstat><d:prop><d:displayname>Privat</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop></d:propstat></d:response>',
        ),
      };
    if (method === 'REPORT' && body.includes('VEVENT'))
      return {
        body: multistatus(
          events
            .map(
              (e) =>
                `<d:response><d:href>${e.href}</d:href><d:propstat><d:prop><d:getetag>${e.etag}</d:getetag><c:calendar-data>${event(e.summary)}</c:calendar-data></d:prop></d:propstat></d:response>`,
            )
            .join(''),
        ),
      };
    if (method === 'PUT') return { status: 201, body: '' };
    return undefined;
  };

  it('findet die Kalender und liest Termine', async () => {
    events = [{ href: '/123/calendars/home/a.ics', etag: '"1"', summary: 'Friseur' }];
    const seen = fakeFetch(route);
    const client = icloudClient('anna@icloud.com', 'app-passwort', () => 'Europe/Berlin', now);
    await client.verify();
    const list = await client.calendar?.list(now(), now());
    expect(list).toEqual([
      {
        id: 'https://p01-caldav.icloud.com/123/calendars/home/a.ics',
        title: 'Friseur',
        start: '2026-06-02T08:00:00.000Z',
        end: '2026-06-02T09:00:00.000Z',
        allDay: false,
        location: '',
        notes: '',
      },
    ]);
    expect(seen[0]?.headers.authorization).toBe(
      `Basic ${Buffer.from('anna@icloud.com:app-passwort').toString('base64')}`,
    );
  });

  it('meldet neue und geänderte Termine', async () => {
    events = [{ href: '/123/calendars/home/a.ics', etag: '"1"', summary: 'Friseur' }];
    fakeFetch(route);
    const calendar = icloudClient('a', 'b', () => 'UTC', now).calendar;
    if (!calendar) throw new Error('fehlt');
    const first = await calendar.news(null);
    expect(first.lines).toEqual([]);
    events = [
      { href: '/123/calendars/home/a.ics', etag: '"2"', summary: 'Friseur später' },
      { href: '/123/calendars/home/b.ics', etag: '"1"', summary: 'Kino' },
    ];
    const second = await calendar.news(first.cursor);
    expect(second.lines).toEqual([
      'New or changed event: "Friseur später" at 2026-06-02T08:00:00.000Z',
      'New or changed event: "Kino" at 2026-06-02T08:00:00.000Z',
    ]);
    expect((await calendar.news(second.cursor)).lines).toEqual([]);
  });

  it('legt Termine im ersten Kalender an', async () => {
    events = [];
    const seen = fakeFetch(route);
    const created = await icloudClient('a', 'b', () => 'UTC', now).calendar?.create({
      title: 'Arzt',
      start: '2026-06-05T07:00:00Z',
      end: '2026-06-05T08:00:00Z',
      allDay: false,
      location: '',
      notes: '',
    });
    const put = seen.find((r) => r.method === 'PUT');
    expect(put?.url).toMatch(
      /^https:\/\/p01-caldav\.icloud\.com\/123\/calendars\/home\/[\w-]+\.ics$/,
    );
    expect(put?.body).toContain('DTSTART:20260605T070000Z');
    expect(put?.headers['if-none-match']).toBe('*');
    expect(created?.title).toBe('Arzt');
  });
});

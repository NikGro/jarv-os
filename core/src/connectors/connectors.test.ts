import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../store.js';
import { Connectors, type Connector } from './connectors.js';
import { fakeFetch } from '../fake-fetch.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const idToken = (email: string) =>
  `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`;

function setup() {
  const store = new Store(':memory:');
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-'));
  const news: [string, string[]][] = [];
  let time = Date.parse('2026-06-01T10:00:00Z');
  const connectors = new Connectors({
    store,
    dir,
    oauth: { google: { clientId: 'id', clientSecret: 'geheim' } },
    timeZone: () => 'Europe/Berlin',
    onNews: (connector, lines) => news.push([connector.data.account, lines]),
    now: () => new Date(time),
  });
  const list = () =>
    Object.values(store.objects).filter((o): o is Connector => o.kind === 'connector');
  return { store, dir, news, connectors, list, later: (ms: number) => (time += ms) };
}

/** Ein Google-Konto mit einer Mail, die `mails` später um neue ergänzt. */
function googleApi(mails: { id: string; at: number }[], offline = () => false) {
  return fakeFetch(({ url }) => {
    if (url === 'https://oauth2.googleapis.com/token')
      return {
        body: {
          access_token: 'zugang-geheim',
          refresh_token: 'dauer-geheim',
          expires_in: 3600,
          id_token: idToken('anna@example.org'),
        },
      };
    if (url.includes('/gmail/') && url.includes('/messages?'))
      return { body: { messages: mails.map(({ id }) => ({ id })) } };
    const mail = mails.find(({ id }) => url.includes(`/messages/${id}?`));
    if (mail)
      return {
        body: {
          id: mail.id,
          internalDate: String(mail.at),
          payload: { headers: [{ name: 'Subject', value: `Mail ${mail.id}` }] },
        },
      };
    if (offline() && url.includes('/calendar/')) return { status: 503, body: 'offline' };
    if (url.includes('/calendar/') || url.includes('/tasks/')) return { body: { items: [] } };
    return undefined;
  });
}

describe('Verbindungen', () => {
  it('verbindet Google über die Rückleitung und meldet danach Neues', async () => {
    const { connectors, list, news, dir } = setup();
    const mails = [{ id: 'm1', at: 1000 }];
    googleApi(mails);
    const url = new URL(connectors.startGoogle('anna', 'https://jarv.example.org'));
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://jarv.example.org/connect/google/callback',
    );
    const state = url.searchParams.get('state') ?? '';

    const connector = await connectors.finishGoogle(state, 'code');
    expect(connector.data).toMatchObject({
      owner: 'anna',
      provider: 'google',
      account: 'anna@example.org',
      services: ['mail', 'calendar', 'tasks'],
    });
    expect(list()).toHaveLength(1);
    // Zugangsdaten liegen verschlüsselt neben der Datenbank, nie im Objekt.
    expect(readFileSync(join(dir, 'konnektoren.json'), 'utf8')).not.toContain('dauer-geheim');
    expect(JSON.stringify(connector)).not.toContain('zugang-geheim');

    await connectors.poll();
    expect(news).toEqual([]);
    mails.unshift({ id: 'm2', at: 2000 });
    await connectors.poll();
    expect(news).toEqual([['anna@example.org', ['New mail from : "Mail m2" — ']]]);
    expect(list()[0]?.data.lastSyncAt).not.toBeNull();
  });

  it('nimmt eine Rückleitung nur einmal und nicht nach Ablauf an', async () => {
    const { connectors, later } = setup();
    googleApi([]);
    const state = new URL(connectors.startGoogle('anna', 'http://jarv.local')).searchParams.get(
      'state',
    );
    await expect(connectors.finishGoogle('falsch', 'code')).rejects.toThrow('abgelaufen');
    later(11 * 60_000);
    await expect(connectors.finishGoogle(state ?? '', 'code')).rejects.toThrow('abgelaufen');
  });

  it('merkt sich Fehler beim Abholen und erneuert abgelaufene Zugänge', async () => {
    const { connectors, list, later } = setup();
    googleApi([]);
    const state =
      new URL(connectors.startGoogle('anna', 'http://jarv.local')).searchParams.get('state') ?? '';
    await connectors.finishGoogle(state, 'code');
    await connectors.poll();

    fakeFetch(() => ({ status: 500, body: 'kaputt' }));
    await connectors.poll();
    expect(list()[0]?.data).toMatchObject({ state: 'failed' });
    expect(list()[0]?.data.error).toContain('500');

    later(2 * 3600_000);
    const seen = googleApi([]);
    await connectors.poll();
    expect(list()[0]?.data).toMatchObject({ state: 'connected', error: null });
    expect(seen[0]?.body).toContain('grant_type=refresh_token');
  });

  it('gibt Konten nur ihrer Person und entfernt sie mit den Zugangsdaten', async () => {
    const { connectors, list, dir } = setup();
    googleApi([]);
    const state =
      new URL(connectors.startGoogle('anna', 'http://jarv.local')).searchParams.get('state') ?? '';
    const connector = await connectors.finishGoogle(state, 'code');
    expect(connectors.services('anna', 'mail')).toHaveLength(1);
    expect(connectors.services('ben', 'mail')).toHaveLength(0);
    expect(() => {
      connectors.remove('ben', connector.id);
    }).toThrow();
    connectors.remove('anna', connector.id);
    expect(list()).toHaveLength(0);
    expect(readFileSync(join(dir, 'konnektoren.json'), 'utf8')).toBe('{}');
  });

  it('nennt nur Anbieter mit App-Registrierung', () => {
    expect(setup().connectors.available()).toEqual({
      google: true,
      microsoft: false,
      icloud: true,
    });
  });
});

it('verliert bei Kalenderfehlern keine bereits abgeholten Mails', async () => {
  const { connectors, news, list } = setup();
  const mails = [{ id: 'm1', at: 1000 }];
  let outage = false;
  googleApi(mails, () => outage);
  const state =
    new URL(connectors.startGoogle('anna', 'https://jarv.example.org')).searchParams.get('state') ??
    '';
  await connectors.finishGoogle(state, 'code');
  await vi.waitFor(() => {
    expect(list()[0]?.data.lastSyncAt).not.toBeNull();
  });
  await connectors.poll();
  mails.unshift({ id: 'm2', at: 2000 });
  outage = true;
  await connectors.poll();
  expect(list()[0]?.data.state).toBe('failed');
  outage = false;
  await connectors.poll();
  await connectors.poll();
  expect(news).toHaveLength(1);
});

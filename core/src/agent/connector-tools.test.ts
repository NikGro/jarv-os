import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Connectors } from '../connectors/connectors.js';
import { fakeFetch } from '../connectors/fake-fetch.js';
import { Store } from '../store.js';
import { createConnectorTools } from './connector-tools.js';
import type { RunContext } from './provider.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const context = (person: string | null): RunContext => ({
  person,
  conversationId: 'c1',
  signal: new AbortController().signal,
  attach: () => undefined,
  offerChoices: () => undefined,
  gesture: () => undefined,
});

function setup() {
  const store = new Store(':memory:');
  const connectors = new Connectors({
    store,
    dir: mkdtempSync(join(tmpdir(), 'jarvos-')),
    oauth: { google: { clientId: 'id', clientSecret: 'geheim' } },
    timeZone: () => 'UTC',
    onNews: () => undefined,
  });
  const tools = Object.fromEntries(createConnectorTools(connectors).map((t) => [t.name, t]));
  const tool = (name: string) => {
    const found = tools[name];
    if (!found) throw new Error(name);
    return found;
  };
  return { connectors, tool };
}

describe('Werkzeuge für Konten', () => {
  it('verlinkt ohne Konto auf die Verbindungen', async () => {
    const { tool } = setup();
    expect(await tool('search_mail').run({ query: '', limit: 5 }, context('anna'))).toContain(
      '(#skills/tools)',
    );
    expect(await tool('list_reminders').run({}, context(null))).toContain('personal conversation');
  });

  it('liest Termine aus dem Konto der Person und meldet Fehler als Text', async () => {
    const { connectors, tool } = setup();
    fakeFetch(({ url }) => {
      if (url.includes('oauth2'))
        return { body: { access_token: 'a', refresh_token: 'r', expires_in: 3600 } };
      if (url.includes('/calendar/'))
        return {
          body: {
            items: [
              {
                id: 'e1',
                summary: 'Zahnarzt',
                start: { dateTime: '2026-06-02T08:00:00Z' },
                end: { dateTime: '2026-06-02T09:00:00Z' },
              },
            ],
          },
        };
      if (url.includes('/gmail/')) return { body: { messages: [] } };
      return undefined;
    });
    const state =
      new URL(connectors.startGoogle('anna', 'http://jarv.local')).searchParams.get('state') ?? '';
    await connectors.finishGoogle(state, 'code');
    const args = { from: '2026-06-01', to: '2026-06-03' };
    expect(await tool('list_calendar_events').run(args, context('anna'))).toContain('"Zahnarzt"');
    expect(await tool('list_calendar_events').run(args, context('ben'))).toContain('No account');

    fakeFetch(() => ({ status: 503, body: 'weg' }));
    expect(await tool('list_calendar_events').run(args, context('anna'))).toContain(
      'did not answer',
    );
  });
});

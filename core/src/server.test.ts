import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { JarvClient, objectsOfKind, type ClientState } from '@jarvos/sdk';
import { ClaudeAccount } from './account.js';
import { ChatService } from './agent/chat.js';
import { SYNC_PATH } from './gateway.js';
import { Journal } from './journal.js';
import { Knowledge } from './knowledge.js';
import { Notebook } from './notebook.js';
import { createRpcHandler } from './rpc.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function startCore(): Promise<string> {
  const store = new Store(':memory:');
  ensureCreature(store);
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-'));
  const context = {
    store,
    knowledge: new Knowledge(join(dir, 'wissen')),
    journal: new Journal(':memory:'),
    notebook: new Notebook(join(dir, 'notizbuch')),
  };
  const account = new ClaudeAccount(
    join(dir, 'geheim'),
    (token) => Promise.resolve(token.endsWith('gut') ? 'ok' : 'rejected'),
    {},
  );
  const chat = new ChatService({
    ...context,
    tools: [],
    provider: {
      // eslint-disable-next-line require-yield -- dieser Anbieter antwortet nie
      async *run() {
        await Promise.resolve();
      },
    },
  });
  const server = createCoreServer(store, {
    rpc: createRpcHandler({ ...context, chat, account }),
    topics: {
      memory: context.knowledge.changes,
      notebook: context.notebook.changes,
      account: account.changes,
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
    () => {
      chat.close();
      context.journal.close();
      store.close();
    },
  );
  const { port } = server.address() as AddressInfo;
  return `ws://127.0.0.1:${String(port)}${SYNC_PATH}`;
}

function connect(url: string): JarvClient {
  const client = new JarvClient(url);
  cleanups.push(() => {
    client.close();
  });
  return client;
}

function waitFor(
  client: JarvClient,
  predicate: (state: ClientState) => boolean,
): Promise<ClientState> {
  return new Promise((resolve) => {
    if (predicate(client.state)) {
      resolve(client.state);
      return;
    }
    const unsubscribe = client.subscribe((state) => {
      if (predicate(state)) {
        unsubscribe();
        resolve(state);
      }
    });
  });
}

describe('Sync zwischen Core und Clients', () => {
  it('liefert beim Verbinden einen Snapshot mit dem Wesen', async () => {
    const client = connect(await startCore());
    const state = await waitFor(client, (s) => s.status === 'online');
    expect(objectsOfKind(state.objects, 'creature')).toHaveLength(1);
  });

  it('zeigt Änderungen eines Clients sofort auf allen anderen', async () => {
    const url = await startCore();
    const a = connect(url);
    const b = connect(url);
    await Promise.all([a, b].map((c) => waitFor(c, (s) => s.status === 'online')));

    const id = await a.dispatch({
      type: 'object.create',
      kind: 'task',
      data: { title: 'Fahrrad' },
    });
    await b.dispatch({ type: 'object.update', id, changes: { done: true } });

    for (const client of [a, b]) {
      const state = await waitFor(client, (s) => s.objects[id]?.rev === 2);
      expect(state.objects[id]?.data).toMatchObject({ title: 'Fahrrad', done: true });
    }
  });

  it('meldet ungültige Aktionen nur dem Absender', async () => {
    const client = connect(await startCore());
    await waitFor(client, (s) => s.status === 'online');
    await expect(
      client.dispatch({ type: 'object.update', id: 'gibt-es-nicht', changes: {} }),
    ).rejects.toThrow('Objekt nicht gefunden');
  });

  it('beantwortet Anfragen und meldet Änderungen am Notizbuch an alle Clients', async () => {
    const url = await startCore();
    const a = connect(url);
    const b = connect(url);
    await Promise.all([a, b].map((c) => waitFor(c, (s) => s.status === 'online')));

    const notified = new Promise<string>((resolve) => {
      b.onNotify(resolve);
    });
    await a.request('notebook.write', { path: 'projekte/umzug.md', content: '# Umzug' });
    expect(await notified).toBe('notebook');
    expect(await b.request('notebook.read', { path: 'projekte/umzug.md' })).toBe('# Umzug\n');
    expect(await b.request('notebook.list', {})).toContainEqual({
      path: 'projekte/umzug.md',
      type: 'file',
    });
  });

  it('gibt verständliche Fehler bei ungültigen Anfragen', async () => {
    const client = connect(await startCore());
    await waitFor(client, (s) => s.status === 'online');
    await expect(client.request('notebook.read', { path: '../geheim.md' })).rejects.toThrow(
      'außerhalb',
    );
    await expect(
      client.request('memory.write', { pillar: 'user', content: 'x'.repeat(5000) }),
    ).rejects.toThrow('Zu lang');
    expect(await client.request('memory.read', { pillar: 'user' })).toEqual({
      content: '',
      limit: 3000,
    });
  });

  it('verbindet ein Claude-Konto, ohne das Token herauszugeben', async () => {
    const client = connect(await startCore());
    await waitFor(client, (s) => s.status === 'online');
    expect(await client.request('account.status', {})).toMatchObject({ state: 'missing' });
    await expect(client.request('account.connect', { token: 'quatsch' })).rejects.toThrow(
      'claude setup-token',
    );
    await expect(
      client.request('account.connect', {
        token: 'sk-ant-oat01-abcdefghijklmnopqrstuvwxyz-schlecht',
      }),
    ).rejects.toThrow('abgelehnt');

    const notified = new Promise<string>((resolve) => {
      client.onNotify(resolve);
    });
    const status = await client.request('account.connect', {
      token: ' sk-ant-oat01-abcdefghijklmnopqrstuvwxyz-gut ',
    });
    expect(status).toMatchObject({ state: 'working', source: 'stored' });
    expect(JSON.stringify(status)).not.toContain('sk-ant');
    expect(await notified).toBe('account');
    expect(await client.request('account.disconnect', {})).toMatchObject({ state: 'missing' });
  });
});

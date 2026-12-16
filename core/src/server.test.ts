import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { JarvClient, objectsOfKind, type ClientState } from '@jarvos/sdk';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';
import { SYNC_PATH } from './gateway.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function startCore(): Promise<string> {
  const store = new Store(':memory:');
  ensureCreature(store);
  const server = createCoreServer(store);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
    () => {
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
});

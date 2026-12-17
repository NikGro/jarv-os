import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { SESSION_COOKIE, UNAUTHORIZED_CLOSE_CODE } from '@jarvos/schema';
import { createRelayServer } from '@jarvos/relay/server';
import { JarvClient, objectsOfKind, type ClientState } from '@jarvos/sdk';
import {
  createDeviceKey,
  decodeInvite,
  startClientHandshake,
  TunnelReply,
  type TunnelRequest,
} from '@jarvos/tunnel';
import { Access } from './access.js';
import { ClaudeAccount } from './account.js';
import { ChatService } from './agent/chat.js';
import { SYNC_PATH } from './gateway.js';
import { Journal } from './journal.js';
import { Knowledge } from './knowledge.js';
import { Notebook } from './notebook.js';
import { Proactive } from './proactive.js';
import { Notifications } from './notifications.js';
import { RemoteLink } from './remote.js';
import { createRpcHandler } from './rpc.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const PASSWORD = 'richtig-geheim';

interface TestCore {
  /** Adresse des Syncs. */
  url: string;
  /** Adresse für HTTP-Anfragen. */
  origin: string;
  access: Access;
  /** Token einer bereits angemeldeten App-Sitzung. */
  token: string;
  remote: RemoteLink;
}

async function startCore(relayUrl?: string): Promise<TestCore> {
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
  const access = new Access(join(dir, 'geheim'));
  const token = await access.setup(PASSWORD, { kind: 'app', name: 'Test' });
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
  const proactive = new Proactive({ store, ready: () => true });
  let syncUrl = '';
  const remote = new RemoteLink({
    relayUrl,
    key: createDeviceKey(),
    access,
    syncUrl: () => syncUrl,
  });
  const server = createCoreServer(store, access, {
    webhook: (id, key, payload) => proactive.webhook(id, key, payload),
    rpc: createRpcHandler({
      ...context,
      chat,
      account,
      access,
      notifications: new Notifications(store, () => 'UTC'),
      remote,
    }),
    topics: {
      memory: context.knowledge.changes,
      notebook: context.notebook.changes,
      account: account.changes,
      access: access.changes,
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
  syncUrl = `ws://127.0.0.1:${String(port)}${SYNC_PATH}`;
  remote.start();
  cleanups.push(() => {
    remote.close();
  });
  return {
    remote,
    url: `ws://127.0.0.1:${String(port)}${SYNC_PATH}`,
    origin: `http://127.0.0.1:${String(port)}`,
    access,
    token,
  };
}

/** Verbindet als App; mit `null` ohne Token. */
function connect(core: TestCore, token: string | null = core.token): JarvClient {
  const client = new JarvClient(core.url, token === null ? {} : { token });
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
    const core = await startCore();
    const a = connect(core);
    const b = connect(core);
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
    const core = await startCore();
    const a = connect(core);
    const b = connect(core);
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

function post(core: TestCore, path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${core.origin}/auth${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

/** Öffnet den Sync wie ein Browser, mit Cookie und Herkunft, und liefert den Schließcode. */
function closeCode(core: TestCore, headers: Record<string, string>): Promise<number | 'offen'> {
  return new Promise((resolve) => {
    const socket = new WebSocket(core.url, 'jarvos', { headers });
    socket.on('message', () => {
      socket.close();
      resolve('offen');
    });
    socket.on('close', (code) => {
      resolve(code);
    });
  });
}

describe('Anmeldung', () => {
  it('lässt den Sync nur mit gültiger Sitzung zu', async () => {
    const core = await startCore();
    const anonymous = connect(core, null);
    await waitFor(anonymous, (s) => s.status === 'unauthorized');
    const stranger = connect(core, 'ausgedacht');
    const state = await waitFor(stranger, (s) => s.status === 'unauthorized');
    expect(state.objects).toEqual({});
  });

  it('richtet das Passwort nur einmal ein und meldet Browser per Cookie an', async () => {
    const core = await startCore();
    expect(await (await fetch(`${core.origin}/auth/status`)).json()).toEqual({
      configured: true,
      authenticated: false,
    });
    const again = await post(core, '/setup', { password: 'noch-ein-passwort' });
    expect(again.status).toBe(400);

    const wrong = await post(core, '/login', { password: 'falsch-falsch' });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toContain('stimmt nicht');

    const response = await post(core, '/login', { password: PASSWORD });
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(await response.json()).toEqual({});
    const session = cookie.split(';')[0] ?? '';
    expect(session.startsWith(`${SESSION_COOKIE}=`)).toBe(true);

    const own = { cookie: session, origin: core.origin, host: new URL(core.origin).host };
    expect(await closeCode(core, own)).toBe('offen');
    // Eine fremde Seite darf das Cookie nicht benutzen.
    expect(await closeCode(core, { ...own, origin: 'https://boese.example' })).toBe(
      UNAUTHORIZED_CLOSE_CODE,
    );

    const logout = await post(core, '/logout', {}, { cookie: session });
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await closeCode(core, own)).toBe(UNAUTHORIZED_CLOSE_CODE);
  });

  it('gibt Apps ein Token und trennt abgemeldete Geräte sofort', async () => {
    const core = await startCore();
    const response = await post(core, '/login', {
      password: PASSWORD,
      kind: 'app',
      name: 'iPhone',
    });
    const { token } = (await response.json()) as { token: string };
    const phone = connect(core, token);
    const admin = connect(core);
    await Promise.all([phone, admin].map((c) => waitFor(c, (s) => s.status === 'online')));

    const sessions = await admin.request('access.sessions', {});
    expect(sessions.map((s) => [s.name, s.kind, s.current])).toEqual(
      expect.arrayContaining([
        ['iPhone', 'app', false],
        ['Test', 'app', true],
      ]),
    );
    const id = sessions.find((s) => s.name === 'iPhone')?.id ?? '';
    await admin.request('access.revoke', { id });
    await waitFor(phone, (s) => s.status === 'unauthorized');
    expect(admin.state.status).toBe('online');
  });

  it('meldet beim Ändern des Passworts alle anderen Geräte ab', async () => {
    const core = await startCore();
    const other = await core.access.login(PASSWORD, { kind: 'app', name: 'Tablet' }, 'x');
    const tablet = connect(core, other);
    const admin = connect(core);
    await Promise.all([tablet, admin].map((c) => waitFor(c, (s) => s.status === 'online')));

    await expect(
      admin.request('access.changePassword', { current: 'falsch-falsch', next: 'neues-passwort' }),
    ).rejects.toThrow('stimmt nicht');
    await expect(
      admin.request('access.changePassword', { current: PASSWORD, next: 'kurz' }),
    ).rejects.toThrow('mindestens');
    await admin.request('access.changePassword', { current: PASSWORD, next: 'neues-passwort' });
    await waitFor(tablet, (s) => s.status === 'unauthorized');
    expect(await admin.request('access.sessions', {})).toHaveLength(1);
    expect((await post(core, '/login', { password: 'neues-passwort' })).status).toBe(200);
  });
});

describe('Webhooks', () => {
  it('wecken den Agenten nur mit dem richtigen Schlüssel', async () => {
    const core = await startCore();
    const client = connect(core);
    await waitFor(client, (s) => s.status === 'online');
    const id = await client.dispatch({
      type: 'object.create',
      kind: 'webhook',
      data: { title: 'Paket', instruction: 'Melde das Paket.' },
    });
    const { key } = (await waitFor(client, (s) => s.objects[id] !== undefined)).objects[id]
      ?.data as { key: string };
    const call = (query: string, init: RequestInit = { method: 'POST', body: 'da' }) =>
      fetch(`${core.origin}/hooks/${id}${query}`, init);
    expect((await call('?key=falsch')).status).toBe(404);
    expect((await call('', { method: 'GET' })).status).toBe(405);
    expect(
      (await call('', { method: 'POST', body: 'da', headers: { authorization: `Bearer ${key}` } }))
        .status,
    ).toBe(202);
    const state = await waitFor(client, (s) =>
      Object.values(s.objects).some((o) => o.kind === 'message'),
    );
    const event = Object.values(state.objects).find((o) => o.kind === 'message');
    expect(event?.data).toMatchObject({ event: { source: 'webhook', title: 'Paket' } });
    expect((await call(`?key=${key}`)).status).toBe(429);
  });
});

/** Startet einen Projekt-Server auf einem freien Port und gibt seine Adresse zurück. */
async function startRelay(): Promise<string> {
  const relay = createRelayServer();
  await new Promise<void>((resolve) => relay.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) =>
        relay.close(() => {
          resolve();
        }),
      ),
  );
  return `ws://127.0.0.1:${String((relay.address() as AddressInfo).port)}`;
}

/** Eine App, die über den Projekt-Server einen verschlüsselten Tunnel zum Gerät öffnet. */
async function openTunnel(relay: string, deviceId: string, publicKey: Uint8Array) {
  const socket = new WebSocket(`${relay}/connect/${deviceId}`);
  cleanups.push(() => {
    socket.close();
  });
  const inbox: Uint8Array[] = [];
  const waiting: ((data: Uint8Array) => void)[] = [];
  let closed: (code: number) => void = () => undefined;
  const closedWith = new Promise<number>((resolve) => (closed = resolve));
  socket.on('message', (data: Buffer) => {
    const next = waiting.shift();
    if (next) next(new Uint8Array(data));
    else inbox.push(new Uint8Array(data));
  });
  socket.on('close', (code) => {
    closed(code);
  });
  const receive = () =>
    new Promise<Uint8Array>((resolve) => {
      const queued = inbox.shift();
      if (queued) resolve(queued);
      else waiting.push(resolve);
    });
  await new Promise((resolve) => socket.once('open', resolve));
  const handshake = startClientHandshake(publicKey);
  socket.send(handshake.hello);
  const session = handshake.finish(await receive());
  return {
    closedWith,
    send(message: TunnelRequest | Record<string, unknown>) {
      socket.send(session.seal(new TextEncoder().encode(JSON.stringify(message))));
    },
    async receive(): Promise<{ type: string } & Record<string, unknown>> {
      return JSON.parse(new TextDecoder().decode(session.open(await receive()))) as {
        type: string;
      };
    },
  };
}

describe('Fernzugriff über den Projekt-Server', () => {
  it('koppelt eine App per Einladung und verbindet sie Ende-zu-Ende mit dem Sync', async () => {
    const relay = await startRelay();
    const core = await startCore(relay);
    await vi.waitFor(() => {
      expect(core.remote.status().state).toBe('online');
    });
    const admin = connect(core);
    await waitFor(admin, (s) => s.status === 'online');
    const { link } = await admin.request('remote.invite', { local: null });
    const invite = decodeInvite(link);
    expect(invite?.relay).toBe(relay);
    if (!invite) return;

    const pairing = await openTunnel(relay, core.remote.deviceId, invite.publicKey);
    pairing.send({ type: 'pair', code: invite.code, name: 'iPhone' });
    const paired = TunnelReply.parse(await pairing.receive());
    expect(paired.type).toBe('tunnel.paired');
    if (paired.type !== 'tunnel.paired') return;
    expect(await admin.request('access.sessions', {})).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'app', name: 'iPhone' })]),
    );

    // Der Code gilt nur einmal.
    const again = await openTunnel(relay, core.remote.deviceId, invite.publicKey);
    again.send({ type: 'pair', code: invite.code, name: 'Dieb' });
    expect(await again.receive()).toMatchObject({ type: 'tunnel.error' });

    const app = await openTunnel(relay, core.remote.deviceId, invite.publicKey);
    app.send({ type: 'sync', token: paired.token });
    app.send({ type: 'request', requestId: 'r1', method: 'remote.status', params: {} });
    expect(await app.receive()).toMatchObject({ type: 'snapshot' });
    expect(await app.receive()).toMatchObject({
      type: 'response',
      requestId: 'r1',
      ok: true,
      result: { state: 'online' },
    });

    const stranger = await openTunnel(relay, core.remote.deviceId, invite.publicKey);
    stranger.send({ type: 'sync', token: 'falsch' });
    expect(await stranger.receive()).toEqual({
      type: 'tunnel.closed',
      code: UNAUTHORIZED_CLOSE_CODE,
    });
  });

  it('koppelt im Heimnetz direkt über /auth/pair', async () => {
    const core = await startCore();
    const { code } = core.access.createPairingCode();
    expect((await post(core, '/pair', { code: 'falsch', name: 'iPad' })).status).toBe(400);
    const response = await post(core, '/pair', { code, name: 'iPad' });
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty('token');
    expect((await post(core, '/pair', { code, name: 'iPad' })).status).toBe(400);
  });
});

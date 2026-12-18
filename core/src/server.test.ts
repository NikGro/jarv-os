import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { SESSION_COOKIE, SYNC_PATH, UNAUTHORIZED_CLOSE_CODE } from '@jarvos/schema';
import { createRelayServer } from '@jarvos/relay/server';
import { JarvClient, objectsOfKind, type ClientState } from '@jarvos/sdk';
import {
  createDeviceKey,
  decodeInvite,
  pairThroughTunnel,
  TUNNEL_FAILED_CODE,
  TunnelSocket,
} from '@jarvos/tunnel';
import { Access } from './access.js';
import { ClaudeAccount } from './account.js';
import { ChatService } from './agent/chat.js';
import { ClaudeLogin } from './claude-login.js';
import { Connectors } from './connectors/connectors.js';
import { Journal } from './journal.js';
import { Knowledge } from './knowledge.js';
import { Migration } from './agent/migration.js';
import { SkillCatalog } from './skill-catalog.js';
import { Skills } from './skills.js';
import { Approvals } from './approvals.js';
import { Jobs } from './jobs.js';
import { Proactive } from './proactive.js';
import { RemoteLink } from './remote.js';
import { createRpcHandler } from './rpc.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';
import { Vault } from './vault.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const PASSWORD = 'richtig-geheim';
const USERNAME = 'anna';

interface TestCore {
  /** Adresse des Syncs. */
  url: string;
  /** Adresse für HTTP-Anfragen. */
  origin: string;
  access: Access;
  /** Token einer bereits angemeldeten App-Sitzung. */
  token: string;
  remote: RemoteLink;
  chat: ChatService;
  /** Wie oft Jarv-OS zurückgesetzt wurde. */
  reset: ReturnType<typeof vi.fn>;
  server: Server;
}

async function startCore(relayUrl?: string): Promise<TestCore> {
  const store = new Store(':memory:');
  ensureCreature(store);
  const reset = vi.fn(() => Promise.resolve());
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-'));
  const context = {
    store,
    knowledge: new Knowledge(join(dir, 'wissen')),
    journal: new Journal(':memory:'),
    skills: new Skills(join(dir, 'skills')),
    approvals: new Approvals({ store, timeZone: () => 'Europe/Berlin' }),
    jobs: new Jobs({ store, open: null }),
    vault: new Vault({ dir: join(dir, 'geheim'), store }),
    connectors: new Connectors({
      store,
      dir: join(dir, 'geheim'),
      oauth: {},
      timeZone: () => 'Europe/Berlin',
      onNews: () => undefined,
    }),
  };
  const account = new ClaudeAccount(
    join(dir, 'geheim'),
    (token) => Promise.resolve(token.endsWith('gut') ? 'ok' : 'rejected'),
    {},
  );
  const access = new Access(join(dir, 'geheim'));
  const token = await access.setup(USERNAME, PASSWORD, { kind: 'app', name: 'Test' });
  const provider = {
    // eslint-disable-next-line require-yield -- dieser Anbieter antwortet nie
    async *run() {
      await Promise.resolve();
    },
  };
  const chat = new ChatService({ ...context, tools: [], provider });
  const proactive = new Proactive({
    store,
    jobs: context.jobs,
    ready: () => true,
    mainConversation: (owner) => (owner ? chat.ensureMain(owner) : null),
    // Ein Arbeitsplatz, in dem jeder Ablauf den Agenten sofort weckt.
    open: (_start, on) => {
      on.prompt?.('Melde das Paket.', null);
      on.exit(0, '');
      return () => undefined;
    },
  });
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
      catalog: new SkillCatalog(context.skills, []),
      migration: new Migration({
        ...context,
        tools: [],
        provider,
        mainConversation: (person) => chat.ensureMain(person),
      }),
      tools: [],
      chat,
      account,
      usage: () => Promise.resolve(null),
      reset,
      login: new ClaudeLogin(account),
      access,
      remote,
    }),
    topics: {
      memory: context.knowledge.changes,
      skills: context.skills.changes,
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
    chat,
    reset,
    url: `ws://127.0.0.1:${String(port)}${SYNC_PATH}`,
    origin: `http://127.0.0.1:${String(port)}`,
    access,
    token,
    server,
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
  it('beendet beim Schließen auch offene Verbindungen', async () => {
    const core = await startCore();
    await waitFor(connect(core), (s) => s.status === 'online');
    await new Promise<void>((resolve) => {
      core.server.close(() => {
        resolve();
      });
    });
  });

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

  it('beantwortet Anfragen und meldet Änderungen an Skills an alle Clients', async () => {
    const core = await startCore();
    const a = connect(core);
    const b = connect(core);
    await Promise.all([a, b].map((c) => waitFor(c, (s) => s.status === 'online')));

    const notified = new Promise<string>((resolve) => {
      b.onNotify(resolve);
    });
    await a.request('skills.write', {
      name: 'umzug-planen',
      description: 'Wenn ein Umzug ansteht.',
      body: '1. Kartons',
    });
    expect(await notified).toBe('skills');
    expect(await b.request('skills.read', { name: 'umzug-planen' })).toMatchObject({
      description: 'Wenn ein Umzug ansteht.',
      body: '1. Kartons',
    });
    expect(await b.request('skills.list', {})).toMatchObject([{ name: 'umzug-planen' }]);
    expect(await b.request('tools.list', {})).toEqual([]);
  });

  it('gibt verständliche Fehler bei ungültigen Anfragen', async () => {
    const client = connect(await startCore());
    await waitFor(client, (s) => s.status === 'online');
    await expect(client.request('skills.read', { name: '../geheim' })).rejects.toThrow(
      'Kleinbuchstaben',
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

  it('richtet das erste Konto nur einmal ein und meldet Browser per Cookie an', async () => {
    const core = await startCore();
    expect(await (await fetch(`${core.origin}/auth/status`)).json()).toEqual({
      configured: true,
      authenticated: false,
    });
    const again = await post(core, '/setup', { username: 'ben', password: 'noch-ein-passwort' });
    expect(again.status).toBe(400);

    const wrong = await post(core, '/login', { username: USERNAME, password: 'falsch-falsch' });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toContain('stimmt nicht');

    const response = await post(core, '/login', { username: USERNAME, password: PASSWORD });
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
      username: USERNAME,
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
    const other = await core.access.login(USERNAME, PASSWORD, { kind: 'app', name: 'Tablet' }, 'x');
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
    expect(
      (await post(core, '/login', { username: USERNAME, password: 'neues-passwort' })).status,
    ).toBe(200);
  });
});

describe('Konten', () => {
  it('zeigt jeder Person nur ihre eigenen Gespräche und Aufgaben', async () => {
    const core = await startCore();
    const anna = connect(core);
    await waitFor(anna, (s) => s.status === 'online');
    const annaId = (await anna.request('people.list', {}))[0]?.id ?? '';
    const ben = await anna.request('people.create', { username: 'Ben', password: 'passwort ben' });
    expect(ben.username).toBe('ben');
    const benClient = connect(
      core,
      await core.access.login('ben', 'passwort ben', { kind: 'app', name: 'Handy' }, 'x'),
    );
    await waitFor(benClient, (s) => s.status === 'online');

    const own = await anna.dispatch({
      type: 'object.create',
      kind: 'conversation',
      data: { owner: ben.id },
    });
    const task = await anna.dispatch({
      type: 'object.create',
      kind: 'task',
      data: { title: 'Müll' },
    });
    const state = await waitFor(anna, (s) => s.objects[task] !== undefined);
    // Wer etwas anlegt, dem gehört es, egal was mitgeschickt wird
    expect(state.objects[own]?.data).toMatchObject({ owner: annaId, kind: 'project' });
    expect(state.objects[task]?.data).toMatchObject({ owner: annaId });

    // Was allen gehört (das Wesen), sieht Ben; Annas Gespräch und Aufgabe nicht
    await waitFor(benClient, (s) => Object.values(s.objects).some((o) => o.kind === 'creature'));
    expect(benClient.state.objects[own]).toBeUndefined();
    expect(benClient.state.objects[task]).toBeUndefined();
    await expect(
      benClient.dispatch({
        type: 'object.create',
        kind: 'message',
        data: { conversationId: own, role: 'user', text: 'Hallo' },
      }),
    ).rejects.toThrow('Gespräch nicht gefunden');
    await expect(benClient.dispatch({ type: 'object.delete', id: own })).rejects.toThrow(
      'nicht gefunden',
    );
    const main = core.chat.ensureMain(annaId);
    await expect(anna.dispatch({ type: 'object.delete', id: main })).rejects.toThrow(
      'Hauptchat bleibt',
    );

    await anna.request('people.remove', { id: ben.id });
    await waitFor(benClient, (s) => s.status === 'unauthorized');
    // Das letzte Konto zu entfernen setzt Jarv-OS zurück
    expect(await anna.request('people.remove', { id: annaId })).toBeNull();
    expect(core.reset).toHaveBeenCalledOnce();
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
      data: { title: 'Paket', run: "jarvos-prompt 'Melde das Paket.'" },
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

    const target = { relay, deviceId: core.remote.deviceId, publicKey: invite.publicKey };
    const token = await pairThroughTunnel(target, invite.code, 'iPhone');
    expect(await admin.request('access.sessions', {})).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'app', name: 'iPhone' })]),
    );
    // Der Code gilt nur einmal.
    await expect(pairThroughTunnel(target, invite.code, 'Dieb')).rejects.toThrow('ungültig');

    // Die App benutzt denselben Client wie die Web-GUI, nur durch den Tunnel.
    const app = new JarvClient(relay, {
      connect: () => new TunnelSocket(target, { type: 'sync', token }),
    });
    cleanups.push(() => {
      app.close();
    });
    const state = await waitFor(app, (s) => s.status === 'online');
    expect(objectsOfKind(state.objects, 'creature')).toHaveLength(1);
    expect(await app.request('remote.status', {})).toMatchObject({ state: 'online' });

    const stranger = new JarvClient(relay, {
      connect: () => new TunnelSocket(target, { type: 'sync', token: 'falsch' }),
    });
    cleanups.push(() => {
      stranger.close();
    });
    await waitFor(stranger, (s) => s.status === 'unauthorized');

    // Ein falscher Geräteschlüssel fällt beim Handschlag auf.
    const impostor = new TunnelSocket(
      { ...target, publicKey: createDeviceKey().publicKey },
      { type: 'sync', token },
    );
    const code = await new Promise<number>((resolve) => {
      impostor.addEventListener('close', (event) => {
        resolve(event.code);
      });
    });
    expect(code).toBe(TUNNEL_FAILED_CODE);
  });

  it('koppelt im Heimnetz direkt über /auth/pair', async () => {
    const core = await startCore();
    const [person] = core.access.people();
    const { code } = core.access.createPairingCode(person?.id ?? '');
    expect((await post(core, '/pair', { code: 'falsch', name: 'iPad' })).status).toBe(400);
    const response = await post(core, '/pair', { code, name: 'iPad' });
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty('token');
    expect((await post(core, '/pair', { code, name: 'iPad' })).status).toBe(400);
  });
});

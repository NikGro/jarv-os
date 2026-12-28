import { legacyAccess } from './legacy-access.fixture.js';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import {
  HISTORY_PAGE,
  type News,
  SESSION_COOKIE,
  SYNC_PATH,
  UNAUTHORIZED_CLOSE_CODE,
} from '@jarvos/schema';
import { JarvClient, messagesOf, objectsOfKind, type ClientState } from '@jarvos/sdk';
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
import { loadDeviceKey, RemoteLink } from './remote.js';
import { createRpcHandler } from './rpc.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Meter } from './consumption.js';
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
  store: Store;
  /** Token einer bereits angemeldeten App-Sitzung. */
  token: string;
  chat: ChatService;
  /** Wie oft Jarv-OS zurückgesetzt wurde. */
  reset: ReturnType<typeof vi.fn>;
  server: Server;
  /** Kappt alle Verbindungen, wie ein Neustart. */
  disconnect: () => void;
}

async function startCore(multiple = false): Promise<TestCore> {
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
  let access = new Access(join(dir, 'geheim'));
  const token = await access.setup(USERNAME, PASSWORD, { kind: 'app', name: 'Test' });
  if (multiple) access = await legacyAccess(join(dir, 'geheim'), { ben: true });
  const provider = {
    // eslint-disable-next-line require-yield -- dieser Anbieter antwortet nie
    async *run() {
      await Promise.resolve();
    },
  };
  const chat = new ChatService({ ...context, tools: [], provider });
  const proactive = new Proactive({
    store,

    ready: () => true,
    mainConversation: () => chat.ensureMain(),
    report: () => undefined,
    // Ein Arbeitsplatz, in dem jeder Ablauf den Agenten sofort weckt.
    open: (_start, on) => {
      on.prompt?.('Melde das Paket.', null);
      on.exit(0, '');
      return () => undefined;
    },
  });
  const remote = new RemoteLink({
    relayUrl: undefined,
    key: loadDeviceKey(join(dir, 'geheim', 'geraet-schluessel')),
    accept: () => undefined,
  });
  const server = createCoreServer(store, access, {
    webhook: (id, key, payload) => proactive.webhook(id, key, payload),
    rpc: createRpcHandler({
      ...context,
      meter: new Meter(':memory:'),
      provider,
      proactive,
      catalog: new SkillCatalog(context.skills, []),
      migration: new Migration({
        ...context,
        provider,
        mainConversation: () => chat.ensureMain(),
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
  const sockets = new Set<Socket>();
  server.on('connection', (socket) => sockets.add(socket));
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
  return {
    chat,
    reset,
    url: `ws://127.0.0.1:${String(port)}${SYNC_PATH}`,
    origin: `http://127.0.0.1:${String(port)}`,
    access,
    store,
    token,
    server,
    disconnect: () => {
      for (const socket of sockets) socket.destroy();
    },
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
      expect(state.objects[id]?.data).toMatchObject({ title: 'Fahrrad', status: 'closed' });
    }
  });

  it('schickt lange Verläufe in Stücken und hält Nachgeladenes über ein Neuverbinden', async () => {
    const core = await startCore();
    const conversationId = core.chat.ensureMain();
    const ids = Array.from(
      { length: 2 * HISTORY_PAGE + 50 },
      (_, i) =>
        core.store.dispatch(
          {
            type: 'object.create',
            kind: 'message',
            data: { conversationId, role: 'agent', text: String(i) },
          },
          'agent',
        ).id,
    );
    const client = connect(core);
    const held = () => messagesOf(client.state.objects, conversationId).map(({ id }) => id);
    await waitFor(client, (s) => s.status === 'online');
    expect(held()).toEqual(ids.slice(-HISTORY_PAGE));
    expect(client.state.older).toEqual([conversationId]);

    // Eine Änderung an einer Nachricht, die hier fehlt, geht folgenlos vorbei.
    core.store.dispatch({ type: 'object.update', id: ids[0], changes: { text: 'neu' } }, 'system');
    await client.loadOlder(conversationId);
    expect(held()).toEqual(ids.slice(-2 * HISTORY_PAGE));

    const loaded = held();
    core.disconnect();
    await waitFor(client, (s) => s.status === 'connecting');
    await waitFor(client, (s) => s.status === 'online');
    expect(held()).toEqual(loaded);

    await client.loadOlder(conversationId, ids[0]);
    expect(held()).toEqual(ids);
    expect(client.state.objects[ids[0] ?? '']?.data).toMatchObject({ text: 'neu' });
    expect(client.state.older).toEqual([]);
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

  it('öffnet den Import nur mit KI-Anbieter und nach dem Onboarding nur im erweiterten Modus', async () => {
    const client = connect(await startCore());
    await waitFor(client, (s) => s.status === 'online');
    await expect(client.request('migration.open', {})).rejects.toThrow('Kein KI-Anbieter');
    await client.request('onboarding.finish', {});
    await expect(client.request('migration.open', {})).rejects.toThrow('erweiterten Modus');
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

describe('Ein Konto pro Installation', () => {
  it('zeigt jedem angemeldeten Gerät alles', async () => {
    const core = await startCore();
    const client = connect(core);
    await waitFor(client, (state) => state.status === 'online');
    expect(await client.request('access.current', {})).toEqual({
      onboarded: false,
      resetRequired: false,
    });
    const task = await client.dispatch({
      type: 'object.create',
      kind: 'task',
      data: { title: 'Müll' },
    });
    await waitFor(connect(core), (current) => current.objects[task] !== undefined);
  });

  it('sperrt den Betrieb nach mehreren Alt-Konten bis zum Werksreset', async () => {
    const core = await startCore(true);
    const client = connect(core);
    await waitFor(client, (state) => state.status === 'online');
    expect(client.state.objects).toEqual({});
    expect(await client.request('access.current', {})).toMatchObject({ resetRequired: true });
    await expect(client.request('account.status', {})).rejects.toThrow('Werksreset');
    await expect(
      client.dispatch({ type: 'object.create', kind: 'task', data: { title: 'Müll' } }),
    ).rejects.toThrow('Werksreset');
    expect(core.reset).not.toHaveBeenCalled();
    expect(await client.request('system.reset', { confirmation: 'reset' })).toBeNull();
    expect(core.reset).toHaveBeenCalledOnce();
  });
});

describe('Neuigkeiten für die App', () => {
  it('nennt jede fertige Antwort seit dem letzten Nachsehen genau einmal', async () => {
    const core = await startCore();
    const news = async (cursor = '') => {
      const query = cursor && `?cursor=${encodeURIComponent(cursor)}`;
      const response = await fetch(`${core.origin}/news${query}`, {
        headers: { cookie: `${SESSION_COOKIE}=${core.token}` },
      });
      return (await response.json()) as News;
    };
    expect((await fetch(`${core.origin}/news`)).status).toBe(401);
    const { id: conversationId } = core.store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { kind: 'main' } },
      'system',
    );
    const reply = (text: string, status: 'done' | 'streaming') =>
      core.store.dispatch(
        {
          type: 'object.create',
          kind: 'message',
          data: { conversationId, role: 'agent', text, status },
        },
        'agent',
      ).id;
    reply('Alt', 'done');
    const running = reply('Läuft', 'streaming');
    const partial = reply('Bekannt. ', 'streaming');
    const first = await news();
    expect(first).toMatchObject({ name: 'Jarv', messages: [] });
    await new Promise((resolve) => setTimeout(resolve, 5));
    core.store.dispatch(
      { type: 'object.update', id: partial, changes: { text: 'Bekannt. Neu ' } },
      'agent',
    );
    const polling = await news(first.cursor);
    core.store.dispatch(
      {
        type: 'object.update',
        id: partial,
        changes: { text: 'Bekannt. Neu dazu.', status: 'done' },
      },
      'agent',
    );
    expect((await news(polling.cursor)).messages.map((m) => m.text)).toEqual(['Neu dazu.']);
    const fresh = reply('**Neu**', 'done');
    core.store.dispatch(
      { type: 'object.update', id: running, changes: { status: 'done' } },
      'agent',
    );
    const afterNetworkLoss = await news(first.cursor.replace(/~.*$/, '~*'));
    expect(afterNetworkLoss.messages.map((m) => m.id)).toEqual([running, partial, fresh]);
    expect((await news(afterNetworkLoss.cursor)).messages).toEqual([]);
    const second = await news(first.cursor);
    expect(second.messages).toEqual([
      { id: running, conversationId, text: 'Läuft' },
      { id: partial, conversationId, text: 'Neu dazu.' },
      { id: fresh, conversationId, text: 'Neu' },
    ]);
    expect((await news(second.cursor)).messages).toEqual([]);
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
    expect((await call(`?key=${key}`)).status).toBe(202);
  });
});

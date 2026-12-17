import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { SYNC_PATH } from '@jarvos/schema';
import { ChatService } from './agent/chat.js';
import { Access } from './access.js';
import { ClaudeAccount } from './account.js';
import { ClaudeLogin } from './claude-login.js';
import { ClaudeProvider, verifyClaudeToken } from './agent/claude.js';
import { createTools } from './agent/tools.js';
import { createNotificationTools } from './agent/notification-tools.js';
import { createWorkspaceTools } from './agent/workspace-tools.js';
import { loadConfig } from './config.js';
import { Journal } from './journal.js';
import { Knowledge } from './knowledge.js';
import { Notebook } from './notebook.js';
import { Notifications } from './notifications.js';
import { ensureSettings, Proactive } from './proactive.js';
import { loadDeviceKey, RemoteLink } from './remote.js';
import { createRpcHandler } from './rpc.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Speech } from './speech.js';
import { Store } from './store.js';
import { ensureWorkspaceKey, Workspace } from './workspace.js';

const config = loadConfig();
/** Wo der Core sich selbst erreicht, wenn er auf allen Adressen lauscht. */
const localHost = (host: string) => (host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host);
const dir = (name: string) => {
  const path = join(config.dataDir, name);
  mkdirSync(path, { recursive: true });
  return path;
};

const database = join(dir('.'), 'jarvos.db');
const store = new Store(database);
ensureCreature(store);
ensureSettings(store);

const context = {
  store,
  knowledge: new Knowledge(dir('wissen')),
  journal: new Journal(database),
  notebook: new Notebook(dir('wissen/notizbuch')),
};
const workspace =
  config.workspaceUrl === undefined
    ? undefined
    : new Workspace(config.workspaceUrl, ensureWorkspaceKey(config.workspaceKeyFile));
const speech = new Speech({
  recognitionUrl: config.speechRecognitionUrl,
  synthesisUrl: config.speechSynthesisUrl,
});
const claude = { workDir: dir('zuhause'), configDir: dir('claude') };
const access = new Access(join(config.dataDir, 'geheim'));
// Was der Agent vor den Konten über den Nutzer wusste, gehört der ersten Person
const adoptLegacyMemory = (): void => {
  const first = access.people()[0];
  if (first) context.knowledge.adoptLegacy(first.id);
};
adoptLegacyMemory();
access.changes.subscribe(adoptLegacyMemory);
const account = new ClaudeAccount(join(config.dataDir, 'geheim'), (token) =>
  verifyClaudeToken(token, claude),
);
const login = new ClaudeLogin(account);
const proactive = new Proactive({
  store,
  ready: () => ['unchecked', 'working'].includes(account.status().state),
});
const remote = new RemoteLink({
  relayUrl: config.relayUrl,
  key: loadDeviceKey(join(config.dataDir, 'geheim', 'geraet-schluessel')),
  access,
  syncUrl: () => `ws://${localHost(config.host)}:${String(config.port)}${SYNC_PATH}`,
});
remote.changes.subscribe(() => {
  const { state, relay, deviceId } = remote.status();
  if (state === 'online')
    console.log(`Projekt-Server verbunden, Gerät ${deviceId} über ${String(relay)}`);
});
const notifications = new Notifications(store, () => proactive.timeZone());
const chat = new ChatService({
  ...context,
  timeZone: () => proactive.timeZone(),
  onEventReply: ({ event, text, conversationId }) => {
    notifications.notify({
      title: event.title,
      body: text,
      source: event.source,
      conversationId,
    });
  },
  people: () => access.people(),
  provider: new ClaudeProvider({ ...claude, credentials: account }),
  tools: [
    ...createTools(context),
    ...createNotificationTools(notifications),
    ...(workspace ? createWorkspaceTools(workspace) : []),
  ],
});
chat.ensureConversation();
proactive.start();

const server = createCoreServer(store, access, {
  webDir: config.webDir,
  workspace,
  speech,
  rpc: createRpcHandler({
    ...context,
    chat,
    account,
    login,
    access,
    notifications,
    remote,
    workspace,
    speech,
  }),
  webhook: (id, key, payload) => proactive.webhook(id, key, payload),
  topics: {
    memory: context.knowledge.changes,
    journal: context.journal.changes,
    notebook: context.notebook.changes,
    account: account.changes,
    access: access.changes,
    remote: remote.changes,
    ...(workspace && { workspace: workspace.changes }),
  },
});
server.listen(config.port, config.host, () => {
  console.log(`Jarv-OS Core läuft auf http://${config.host}:${String(config.port)}`);
  remote.start();
});

const shutdown = (): void => {
  proactive.stop();
  remote.close();
  chat.close();
  login.cancel();
  server.close(() => {
    context.journal.close();
    store.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

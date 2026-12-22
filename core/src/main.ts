import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ToolInfo } from '@jarvos/schema';
import { Mcp } from './mcp.js';
import { Providers } from './agent/api-provider.js';
import { TriggerConflicts } from './agent/trigger-conflicts.js';
import { TaskWatcher } from './agent/task-watcher.js';
import { ChatService } from './agent/chat.js';
import { Access } from './access.js';
import { ClaudeAccount } from './account.js';
import { ClaudeLogin } from './claude-login.js';
import { ClaudeProvider, readClaudeUsage, verifyClaudeToken, WEB_TOOLS } from './agent/claude.js';
import { createCollectionTools, loadCollection } from './agent/collection-tools.js';
import { Learner } from './agent/learner.js';
import { Migration } from './agent/migration.js';
import { createSyncInventory } from './agent/sync-inventory.js';
import { SyncWatcher } from './agent/sync-watcher.js';
import { EventWatcher } from './agent/event-watcher.js';
import { createConnectorTools } from './agent/connector-tools.js';
import { Connectors } from './connectors/connectors.js';
import { compact } from './agent/compact.js';
import { summarizeSearch } from './agent/history-search.js';
import { createTools } from './agent/tools.js';
import { createVaultTools } from './agent/vault-tools.js';
import { createBrowserTools } from './agent/browser-tools.js';
import { createCatalogTools } from './agent/catalog-tools.js';
import { createWorkspaceTools } from './agent/workspace-tools.js';
import { loadConfig } from './config.js';
import { Jobs } from './jobs.js';
import { Journal } from './journal.js';
import { Knowledge } from './knowledge.js';
import { moveNotebook } from './legacy-notebook.js';
import { migrateTriggers } from './legacy-triggers.js';
import { Skills } from './skills.js';
import { announceReply } from './announce.js';
import { Approvals } from './approvals.js';
import { Proactive } from './proactive.js';
import { currentSettings, ensureSettings } from './settings.js';
import { finishRemovals, createRpcHandler } from './rpc.js';
import { SelfAddresses } from './device.js';
import { createCoreServer, ensureCreature } from './server.js';
import { SkillCatalog } from './skill-catalog.js';
import { Speech } from './speech.js';
import { Store } from './store.js';
import { requestReset, completeReset } from './reset.js';
import { TaskSweeper } from './tasks.js';
import { claimUnowned } from './visibility.js';
import { Vault } from './vault.js';
import { Watchers, type OpenWatch } from './watchers.js';
import { ensureWorkspaceKey, Workspace } from './workspace.js';

const config = loadConfig();
const dir = (name: string) => {
  const path = join(config.dataDir, name);
  mkdirSync(path, { recursive: true });
  return path;
};

const workspace =
  config.workspaceUrl === undefined
    ? undefined
    : new Workspace(config.workspaceUrl, ensureWorkspaceKey(config.workspaceKeyFile));
if (await completeReset(config.dataDir, workspace))
  console.log('Jarv-OS wurde auf Werkseinstellungen zurückgesetzt.');
const database = join(dir('.'), 'jarvos.db');
const store = new Store(database);
ensureCreature(store);
ensureSettings(store);
const migrated = migrateTriggers(store);
if (migrated > 0) console.log(`${String(migrated)} Auslöser ins neue Format übernommen`);

const openWatch: OpenWatch | null = workspace ? (start, on) => workspace.watch(start, on) : null;
const access = new Access(join(config.dataDir, 'geheim'));
const knowledge = new Knowledge(dir('wissen'));
const approvals: Approvals = new Approvals({
  store,
  timeZone: (): string => proactive.timeZone(),
  decisions: () => {
    const owner = access.people()[0]?.id;
    return owner && !access.resetRequired ? { owner, knowledge } : null;
  },
});
const journal = new Journal(database);
const jobs = new Jobs({
  store,
  journal,
  open: openWatch,
});
const connectors = new Connectors({
  store,
  dir: join(config.dataDir, 'geheim'),
  oauth: config.oauth,
  timeZone: () => proactive.timeZone(),
  onNews: ({ id, data: { owner, provider, account } }, lines, batchId) => {
    eventWatcher.news({ owner, label: `${provider} ${account}` }, lines, {
      connectorId: id,
      id: batchId,
    });
  },
});
const context = {
  store,
  approvals,
  jobs,
  connectors,
  vault: new Vault({ dir: join(config.dataDir, 'geheim'), store }),
  knowledge,
  journal,
  skills: new Skills(dir('wissen/skills')),
};
const catalog = new SkillCatalog(context.skills);
const speech = new Speech({
  recognitionUrl: config.speechRecognitionUrl,
  synthesisUrl: config.speechSynthesisUrl,
});
const claude = { workDir: dir('zuhause'), configDir: dir('claude') };

const account = new ClaudeAccount(join(config.dataDir, 'geheim'), (token) =>
  verifyClaudeToken(token, claude),
);
const login = new ClaudeLogin(account);
/** Wem etwas gehört: der Person oder, wenn es niemandem gehört, der ersten Person. */
const personOf = (owner: string | null): string | null => owner ?? access.people()[0]?.id ?? null;
const proactive = new Proactive({
  dir: join(config.dataDir, 'geheim'),
  limited: () => provider.status().limit !== null,
  recordFailure: (title, reason) => {
    journal.add({
      kind: 'process',
      state: 'failed',
      conversationId: null,
      subject: title,
      summary: reason,
    });
  },
  store,
  ready: () => !access.resetRequired && ['unchecked', 'working'].includes(provider.status().state),
  mainConversation: (owner): string | null => {
    const person = personOf(owner);
    return person ? chat.ensureMain(person) : null;
  },
  open: openWatch,
  report: (owner, label, data) => {
    const person = personOf(owner);
    if (person) eventWatcher.news({ owner: person, label }, data.split('\n'));
  },
});
const mcp = new Mcp({
  dir: join(config.dataDir, 'geheim'),
  workspace: workspace ?? null,
  vault: context.vault,
  approvals,
  advanced: () => currentSettings(store).advanced,
  news: (owner, label, text) => {
    eventWatcher.news({ owner, label }, [text]);
  },
});
const connectorTools = createConnectorTools(connectors);
const ownTools = [
  ...createTools({
    ...context,
    compact: (text, limit, context) => compact(provider, text, limit, context),
    summarize: (hits, query, owner) => summarizeSearch(provider, hits, query, owner, 'de'),
  }),
  ...createVaultTools(context.vault),
  ...connectorTools,
  ...mcp.tools(),
  ...createCatalogTools(catalog),
  ...(workspace
    ? [
        ...createWorkspaceTools(store, workspace, approvals, jobs, context.vault),
        ...createBrowserTools(workspace, context.vault),
      ]
    : []),
];
// Die Werkzeug-Sammlung läuft im Arbeitsplatz; ohne ihn gibt es sie nicht.
const collection = workspace
  ? loadCollection(config.toolsDir, new Set(ownTools.map((tool) => tool.name)))
  : [];
const tools = [...ownTools, ...(workspace ? createCollectionTools(collection, workspace) : [])];
const toolInfo: ToolInfo[] = [
  ...ownTools.map(({ name }) => ({ name, source: 'jarvos' as const })),
  ...collection.map(({ name }) => ({ name, source: 'collection' as const })),
  ...WEB_TOOLS.map((name) => ({ name, source: 'claude' as const })),
];
const provider: Providers = new Providers({
  account,
  store,
  dir: join(config.dataDir, 'geheim'),
  claude: new ClaudeProvider({
    ...claude,
    credentials: account,
    models: () => currentSettings(store).models,
  }),
});
const learner = new Learner({ ...context, provider, tools });
const migration = new Migration({
  inbox: join(config.dataDir, 'geheim', 'umzug.db'),
  relay: process.env.JARVOS_RELAY_URL ?? '',
  ...context,
  provider,
  tools,
  mainConversation: (person) => chat.ensureMain(person),
});
const syncWatcher = new SyncWatcher({
  ...createSyncInventory(store, context.skills, tools, workspace, () =>
    mcp.list(access.people()[0]?.id ?? ''),
  ),
  ready: () =>
    provider.status().limit === null && ['unchecked', 'working'].includes(provider.status().state),
  dir: join(config.dataDir, 'geheim'),
  store,
  provider,
  jobs,
  intervalMinutes: () => currentSettings(store).sync.intervalMinutes,
  rules: (owner) => context.knowledge.read('rules', owner),
});
const eventWatcher = new EventWatcher({
  dir: join(config.dataDir, 'geheim'),
  exists: (owner) => access.people().some((person) => person.id === owner),
  connectorExists: (id) => store.get(id)?.kind === 'connector',
  provider,
  jobs,
  ready: () =>
    !access.resetRequired &&
    provider.status().limit === null &&
    ['unchecked', 'working'].includes(provider.status().state),
  proactivity: () => currentSettings(store).proactivity,
  rules: (owner) => context.knowledge.read('rules', owner),
  discovery: {
    owner: () => access.people()[0]?.id ?? null,
    intervalMinutes: () => currentSettings(store).discoveryIntervalMinutes,
    sources: (owner) => {
      const services = new Set(
        store
          .byKind('connector')
          .filter(({ data }) => data.owner === owner && data.state === 'connected')
          .flatMap(({ data }) => data.services),
      );
      if (!services.size && !mcp.hasSources(owner)) return null;
      const available = new Set<string>();
      if (services.has('calendar')) available.add('list_calendar_events');
      if (services.has('mail')) available.add('search_mail');
      if (services.has('tasks')) available.add('list_reminders');
      const skills = context.skills.list();
      return {
        owner,
        skills,
        tools: [
          ...connectorTools.filter(({ name }) => available.has(name)),
          ...tools.filter(
            ({ name }) =>
              (name === 'read_skill' && skills.length > 0) ||
              (name === 'mcp_resources' && mcp.hasSources(owner)),
          ),
        ],
      };
    },
  },
  mainConversation: (owner) => chat.ensureMain(owner),
  wake: (owner, title, text, payload, id) =>
    proactive.event(owner, 'connector', title, text, null, payload, id) !== null,
});

const conflicts = new TriggerConflicts(join(config.dataDir, 'geheim'), knowledge);
const chat = new ChatService({
  conflicts: conflicts.tool.bind(conflicts),
  ...context,
  timeZone: () => proactive.timeZone(),
  onLimit: (message) => {
    proactive.deferLimited(message.data);
  },
  onReply: (conversationId) => {
    learner.schedule(conversationId);
  },
  notes: (conversationId) => syncWatcher.takeNotes(conversationId),
  onEventReply: ({ event, messageId }) => {
    // Das Hatching läuft vor den Augen der Person; dafür braucht es keine Mitteilung.
    if (event.source === 'hatching') return;
    announceReply(store, messageId);
  },
  people: () => access.people(),
  provider,
  tools: syncWatcher.watch(tools),
});
/**
 * Hält die Konten und ihre Daten beisammen: Was aus der Zeit vor den Konten stammt, gehört
 * der ersten Person, und jede Person hat ihren Hauptchat.
 */
const settlePeople = (): void => {
  const people = access.people();
  const first = people[0];
  if (first) {
    context.knowledge.adoptLegacy(first.id);
    claimUnowned(store, first.id);
  }
  for (const person of people) chat.ensureMain(person.id);
};
const taskWatcher = new TaskWatcher({
  readFile: async (path) => (await workspace?.read(path))?.content ?? undefined,
  store,
  jobs,
  provider,
  tools: syncWatcher.watch(tools),
  dir: join(config.dataDir, 'geheim'),
  owner: () => (access.resetRequired ? null : (access.people()[0]?.id ?? null)),
  chat: (owner) => chat.ensureMain(owner),
  busy: () => chat.busy || !['working', 'unchecked'].includes(provider.status().state),
  reserve: async () => {
    if (provider.api)
      return (
        provider.status().limit === null &&
        !(await provider.usage())?.some((w) => w.kind === 'seven_day' && w.utilization >= 80)
      );
    const token = account.token();
    if (!token || provider.status().limit) return false;
    const windows = await readClaudeUsage(token, claude);
    return !windows?.some((w) => w.kind === 'seven_day' && w.utilization >= 80);
  },
  rules: (owner) => context.knowledge.read('rules', owner),
  notify: (id) => announceReply(store, id),
});
const sweeper = new TaskSweeper(store);
const watchers = new Watchers({
  dir: join(config.dataDir, 'geheim'),
  store,
  open: openWatch,
  failed: ({ id, data: { owner, title } }) => {
    proactive.event(
      owner,
      'watcher',
      title,
      'This script trigger stopped after repeated failures and was disabled. Tell the user briefly and offer to check the trigger.',
      id,
    );
  },
  wake: (id, lines, skipped) => {
    proactive.watched(id, lines, skipped);
  },
});
if (!access.resetRequired) {
  finishRemovals({ ...context, access, migration });
  settlePeople();
  approvals.migrate();
  access.changes.subscribe(() => {
    eventWatcher.prune();
    syncWatcher.prune();
    settlePeople();
  });
  mcp.start();
  connectors.start();
  eventWatcher.startDiscovery();
  syncWatcher.start();
  proactive.start();
  taskWatcher.start();
  sweeper.start();
  watchers.start();
}
if (workspace && !access.resetRequired) {
  moveNotebook(join(config.dataDir, 'wissen', 'notizbuch'), workspace).then(
    (count) => {
      if (count > 0) console.log(`Notizbuch mit ${String(count)} Dateien ins Zuhause übertragen`);
    },
    (error: unknown) => {
      console.warn('Notizbuch nicht übertragen, nächster Versuch beim Start:', error);
    },
  );
}

const server = createCoreServer(store, access, {
  webDir: config.webDir,
  addresses: new SelfAddresses({ port: config.port, publicUrls: config.publicUrls }),
  speech,
  workspace,
  rpc: createRpcHandler({
    ...context,
    provider,
    proactive,
    catalog,
    migration,
    tools: toolInfo,
    mcp,
    chat,
    account,
    // Gelöscht wird beim nächsten Start; Docker startet den Core nach dem Beenden neu.
    reset: () => {
      requestReset(config.dataDir, Boolean(workspace));
      setTimeout(shutdown, 500);
      return Promise.resolve();
    },
    providers: provider,
    usage: () => {
      if (provider.api) return provider.usage();
      const token = account.token();
      return token ? readClaudeUsage(token, claude) : Promise.resolve(null);
    },
    login,
    access,
    workspace,
    speech,
  }),
  webhook: (id, key, payload) => proactive.webhook(id, key, payload),
  geminiCallback: (state, code) => provider.logins.callback(state, code),
  mcpCallback: (state, code) => mcp.finish(state, code),
  googleCallback: (state, code) => connectors.finishGoogle(state, code),
  topics: {
    memory: context.knowledge.changes,
    journal: context.journal.changes,
    skills: context.skills.changes,
    account: account.changes,
    access: access.changes,
    vault: context.vault.changes,
    ...(workspace && {
      workspace: workspace.changes,
      commands: workspace.commands,
      browser: workspace.browserViews,
    }),
  },
});
server.listen(config.port, config.host, () => {
  console.log(`Jarv-OS Core läuft auf http://${config.host}:${String(config.port)}`);
});

const shutdown = (): void => {
  proactive.stop();
  provider.close();
  taskWatcher.close();
  sweeper.stop();
  watchers.stop();
  jobs.close();
  context.vault.close();
  learner.close();
  migration.close();
  syncWatcher.close();
  eventWatcher.close();
  mcp.close();
  connectors.close();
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

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ChatService } from './agent/chat.js';
import { Access } from './access.js';
import { ClaudeAccount } from './account.js';
import { ClaudeProvider, verifyClaudeToken } from './agent/claude.js';
import { createTools } from './agent/tools.js';
import { loadConfig } from './config.js';
import { Journal } from './journal.js';
import { Knowledge } from './knowledge.js';
import { Notebook } from './notebook.js';
import { createRpcHandler } from './rpc.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';

const config = loadConfig();
const dir = (name: string) => {
  const path = join(config.dataDir, name);
  mkdirSync(path, { recursive: true });
  return path;
};

const database = join(dir('.'), 'jarvos.db');
const store = new Store(database);
ensureCreature(store);

const context = {
  store,
  knowledge: new Knowledge(dir('wissen')),
  journal: new Journal(database),
  notebook: new Notebook(dir('wissen/notizbuch')),
};
const claude = { workDir: dir('zuhause'), configDir: dir('claude') };
const access = new Access(join(config.dataDir, 'geheim'));
const account = new ClaudeAccount(join(config.dataDir, 'geheim'), (token) =>
  verifyClaudeToken(token, claude),
);
const chat = new ChatService({
  ...context,
  provider: new ClaudeProvider({ ...claude, credentials: account }),
  tools: createTools(context),
});
chat.ensureConversation();

const server = createCoreServer(store, access, {
  webDir: config.webDir,
  rpc: createRpcHandler({ ...context, chat, account, access }),
  topics: {
    memory: context.knowledge.changes,
    journal: context.journal.changes,
    notebook: context.notebook.changes,
    account: account.changes,
    access: access.changes,
  },
});
server.listen(config.port, config.host, () => {
  console.log(`Jarv-OS Core läuft auf http://${config.host}:${String(config.port)}`);
});

const shutdown = (): void => {
  chat.close();
  server.close(() => {
    context.journal.close();
    store.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

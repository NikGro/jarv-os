import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ChatService } from './agent/chat.js';
import { ClaudeProvider } from './agent/claude.js';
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
const chat = new ChatService({
  ...context,
  provider: new ClaudeProvider({ workDir: dir('zuhause'), configDir: dir('claude') }),
  tools: createTools(context),
});
chat.ensureConversation();

const server = createCoreServer(store, {
  rpc: createRpcHandler({ ...context, chat }),
  topics: {
    memory: context.knowledge.changes,
    journal: context.journal.changes,
    notebook: context.notebook.changes,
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

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ChatService } from './agent/chat.js';
import { ClaudeProvider } from './agent/claude.js';
import { createTools } from './agent/tools.js';
import { loadConfig } from './config.js';
import { Knowledge } from './knowledge.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';

const config = loadConfig();
const dir = (name: string) => {
  const path = join(config.dataDir, name);
  mkdirSync(path, { recursive: true });
  return path;
};

const store = new Store(join(dir('.'), 'jarvos.db'));
ensureCreature(store);

const knowledge = new Knowledge(dir('wissen'));
const chat = new ChatService({
  store,
  knowledge,
  provider: new ClaudeProvider({ workDir: dir('zuhause'), configDir: dir('claude') }),
  tools: createTools(store, knowledge),
});
chat.ensureConversation();

const server = createCoreServer(store);
server.listen(config.port, config.host, () => {
  console.log(`Jarv-OS Core läuft auf http://${config.host}:${String(config.port)}`);
});

const shutdown = (): void => {
  chat.close();
  server.close(() => {
    store.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

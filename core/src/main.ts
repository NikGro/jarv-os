import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { createCoreServer, ensureCreature } from './server.js';
import { Store } from './store.js';

const config = loadConfig();
mkdirSync(config.dataDir, { recursive: true });

const store = new Store(join(config.dataDir, 'jarvos.db'));
ensureCreature(store);

const server = createCoreServer(store);
server.listen(config.port, config.host, () => {
  console.log(`Jarv-OS Core läuft auf http://${config.host}:${String(config.port)}`);
});

const shutdown = (): void => {
  server.close(() => {
    store.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

import { createRelayServer } from './server.js';

const port = Number(process.env.JARVOS_RELAY_PORT ?? 8080);
const server = createRelayServer({
  reports: {
    directory: process.env.JARVOS_RELAY_REPORTS ?? '/reports',
    repository: process.env.JARVOS_RELAY_REPOSITORY ?? 'NikGro/jarv-os',
  },
});
server.listen(port, process.env.JARVOS_RELAY_HOST ?? '0.0.0.0', () => {
  console.log(`Projekt-Server bereit auf Port ${String(port)}`);
});

const shutdown = (): void => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

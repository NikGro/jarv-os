import { createServer, type Server } from 'node:http';
import { defaultCreatureColor } from '@jarvos/theme';
import { attachGateway, type GatewayOptions } from './gateway.js';
import type { Store } from './store.js';

/** Legt beim ersten Start das Wesen an, damit die Oberfläche nie ohne Akzentfarbe ist. */
export function ensureCreature(store: Store): void {
  const exists = Object.values(store.objects).some((object) => object.kind === 'creature');
  if (!exists) {
    store.dispatch(
      {
        type: 'object.create',
        kind: 'creature',
        data: { name: 'Jarv', color: defaultCreatureColor },
      },
      'system',
    );
  }
}

/** HTTP-Server mit Gesundheitsprüfung und WebSocket-Sync. */
export function createCoreServer(store: Store, options: GatewayOptions = {}): Server {
  const server = createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: true, seq: store.seq }));
      return;
    }
    response.writeHead(404).end();
  });
  const wss = attachGateway(server, store, options);
  server.on('close', () => {
    wss.close();
  });
  return server;
}

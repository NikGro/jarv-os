import { createServer, type Server } from 'node:http';
import { defaultCreatureColor } from '@jarvos/theme';
import type { Access } from './access.js';
import { handleAuth } from './auth.js';
import { attachGateway, type GatewayOptions } from './gateway.js';
import { handleHooks, type WebhookHandler } from './hooks.js';
import { serveStatic } from './static.js';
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

export interface CoreServerOptions extends GatewayOptions {
  /** Verzeichnis der gebauten Web-GUI. Ohne wird nur die API angeboten (Entwicklung mit Vite). */
  webDir?: string | undefined;
  /** Nimmt Aufrufe von Webhooks an. */
  webhook?: WebhookHandler;
}

/**
 * HTTP-Server mit Gesundheitsprüfung, Anmeldung, WebSocket-Sync und auf Wunsch der Web-GUI.
 * Die Dateien der Oberfläche sind öffentlich, damit sie die Anmeldung zeigen kann; alle
 * Daten laufen über den Sync, und der verlangt eine Sitzung.
 */
export function createCoreServer(
  store: Store,
  access: Access,
  options: CoreServerOptions = {},
): Server {
  const server = createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: true, seq: store.seq }));
      return;
    }
    if (handleAuth(access, request, response)) return;
    if (options.webhook && handleHooks(options.webhook, request, response)) return;
    if (options.webDir && serveStatic(options.webDir, request, response)) return;
    response.writeHead(404).end();
  });
  const wss = attachGateway(server, store, access, options);
  server.on('close', () => {
    wss.close();
  });
  return server;
}

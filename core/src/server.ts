import { Server, type RequestListener } from 'node:http';
import { SYNC_PATH, TERMINAL_PATH } from '@jarvos/schema';
import { defaultCreatureColor } from '@jarvos/theme';
import type { Access } from './access.js';
import { handleAuth } from './auth.js';
import { handleDevice, type SelfAddresses } from './device.js';
import { createGateway, type GatewayOptions } from './gateway.js';
import { handleHooks, type WebhookHandler } from './hooks.js';
import { serveStatic } from './static.js';
import { handleSpeech } from './speech-http.js';
import type { Speech } from './speech.js';
import type { Store } from './store.js';
import { createTerminalBridge } from './terminal.js';
import type { Workspace } from './workspace.js';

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
  /** Arbeitsplatz, dessen Terminal unter `TERMINAL_PATH` erreichbar ist. */
  workspace?: Workspace | undefined;
  /** Sprach-Pipeline für Diktat und Vorlesen. */
  speech?: Speech | undefined;
  /** Eigene Adressen für den Bildschirm am Gerät; `/health` nennt dann die Kennung des Laufs. */
  addresses?: SelfAddresses | undefined;
}

/**
 * HTTP-Server, der beim Schließen auch die WebSocket-Verbindungen beendet. `close` wartet
 * sonst, bis alle Verbindungen von selbst enden, und offene Syncs tun das nie.
 */
class CoreServer extends Server {
  constructor(
    listener: RequestListener,
    private readonly closeSockets: () => void,
  ) {
    super(listener);
  }

  override close(callback?: (error?: Error) => void): this {
    this.closeSockets();
    return super.close(callback);
  }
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
  const gateway = createGateway(store, access, options);
  const terminals = options.workspace && createTerminalBridge(access, options.workspace);
  const server = new CoreServer(
    (request, response) => {
      if (request.url === '/health') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({ ok: true, seq: store.seq, instance: options.addresses?.instance }),
        );
        return;
      }
      if (handleAuth(access, request, response)) return;
      if (options.addresses && handleDevice(access, options.addresses, request, response)) return;
      if (options.webhook && handleHooks(options.webhook, request, response)) return;
      if (options.speech && handleSpeech(options.speech, access, request, response)) return;
      if (options.webDir && serveStatic(options.webDir, request, response)) return;
      response.writeHead(404).end();
    },
    () => {
      gateway.close();
      for (const client of gateway.clients) client.terminate();
      terminals?.close();
    },
  );
  server.on('upgrade', (request, socket, head) => {
    const { pathname } = new URL(request.url ?? '/', 'http://core');
    if (pathname === SYNC_PATH) {
      gateway.handleUpgrade(request, socket, head, (client) => {
        gateway.emit('connection', client, request);
      });
    } else if (pathname === TERMINAL_PATH && terminals) {
      terminals.handleUpgrade(request, socket, head);
    } else {
      socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
    }
  });
  return server;
}

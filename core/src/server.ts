import { Server, type RequestListener } from 'node:http';
import { SYNC_PATH } from '@jarvos/schema';
import { defaultCreatureColor } from '@jarvos/theme';
import { RELAY_MAX_PAYLOAD, TUNNEL_PATH } from '@jarvos/tunnel';
import { WebSocketServer } from 'ws';
import type { Access } from './access.js';
import { handleAuth } from './auth.js';
import { handleConnect, type GoogleCallback } from './connect-http.js';
import { handleDevice, type SelfAddresses } from './device.js';
import { createGateway, type GatewayOptions } from './gateway.js';
import { handleFiles } from './files-http.js';
import { handleHooks, type WebhookHandler } from './hooks.js';
import { serveStatic } from './static.js';
import { handleNews } from './news-http.js';
import { handleSpeech } from './speech-http.js';
import type { Speech } from './speech.js';
import type { RemoteLink } from './remote.js';
import type { Store } from './store.js';
import type { Workspace } from './workspace.js';

/** Legt beim ersten Start das Wesen an, damit die Oberfläche nie ohne Akzentfarbe ist. */
export function ensureCreature(store: Store): void {
  const exists = store.byKind('creature').length > 0;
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
  /** Schließt die Anmeldung bei Google für eine Verbindung ab. */
  googleCallback?: GoogleCallback;
  mcpCallback?: GoogleCallback;
  geminiCallback?: GoogleCallback;
  /** Nimmt Apps an, die im Heimnetz direkt verbunden sind. */
  remote?: RemoteLink;
  /** Arbeitsplatz, aus dem sich Dateien herunterladen lassen. */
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
  const tunnels = new WebSocketServer({ noServer: true, maxPayload: RELAY_MAX_PAYLOAD });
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
      if (!access.resetRequired) {
        if (options.addresses && handleDevice(access, options.addresses, request, response)) return;
        if (options.webhook && handleHooks(options.webhook, request, response)) return;
        if (
          options.googleCallback &&
          handleConnect(
            options.googleCallback,
            request,
            response,
            options.mcpCallback,
            options.geminiCallback,
          )
        )
          return;
        if (handleNews(store, access, request, response)) return;
        if (options.workspace && handleFiles(options.workspace, access, request, response)) return;
        if (options.speech && handleSpeech(options.speech, access, request, response)) return;
      }
      if (options.webDir && serveStatic(options.webDir, request, response)) return;
      response.writeHead(404).end();
    },
    () => {
      gateway.close();
      for (const client of [...gateway.clients, ...tunnels.clients]) client.terminate();
    },
  );
  server.on('upgrade', (request, socket, head) => {
    const { pathname } = new URL(request.url ?? '/', 'http://core');
    if (pathname === SYNC_PATH) {
      gateway.handleUpgrade(request, socket, head, (client) => {
        gateway.emit('connection', client, request);
      });
    } else if (pathname === TUNNEL_PATH && options.remote) {
      const { remote } = options;
      tunnels.handleUpgrade(request, socket, head, (app) => {
        remote.acceptLocal(app);
      });
    } else {
      socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
    }
  });
  return server;
}

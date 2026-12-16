import type { Server } from 'node:http';
import { ClientMessage, type ServerMessage, type Topic } from '@jarvos/schema';
import { WebSocketServer, type WebSocket } from 'ws';
import { AccountError } from './account.js';
import type { Emitter } from './emitter.js';
import { LimitError } from './knowledge.js';
import { NotebookError } from './notebook.js';
import { RpcError, type RpcHandler } from './rpc.js';
import { ActionError, type Store } from './store.js';

export const SYNC_PATH = '/sync';

export interface GatewayOptions {
  /** Beantwortet Anfragen, die keine Objekte verändern. */
  rpc?: RpcHandler;
  /** Bereiche, deren Änderungen an alle Clients gemeldet werden. */
  topics?: Partial<Record<Topic, Emitter>>;
}

/** Fehler, deren Text der Client sehen darf. Alles andere wird als „Interner Fehler“ gemeldet. */
const userErrors = [ActionError, RpcError, LimitError, NotebookError, AccountError];

function errorMessage(error: unknown): string {
  if (userErrors.some((type) => error instanceof type)) return (error as Error).message;
  console.error('Anfrage fehlgeschlagen', error);
  return 'Interner Fehler';
}

/**
 * WebSocket-Sync: Jeder Client bekommt beim Verbinden einen Snapshot, danach nur noch
 * JSON-Patches. Änderungen kommen ausschließlich als Aktionen an.
 */
export function attachGateway(
  server: Server,
  store: Store,
  { rpc, topics = {} }: GatewayOptions = {},
): WebSocketServer {
  const wss = new WebSocketServer({ server, path: SYNC_PATH });

  const send = (socket: WebSocket, message: ServerMessage): void => {
    // Antworten auf Anfragen können eintreffen, nachdem der Client gegangen ist.
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };

  const broadcast = (message: ServerMessage): void => {
    const data = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === client.OPEN) client.send(data);
    }
  };

  const unsubscribers = [
    store.subscribe(({ event, ops }) => {
      broadcast({ type: 'patch', seq: event.seq, ops });
    }),
    ...Object.entries(topics).map(([topic, emitter]) =>
      emitter.subscribe(() => {
        broadcast({ type: 'notify', topic: topic as Topic });
      }),
    ),
  ];
  wss.on('close', () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  });

  wss.on('connection', (socket) => {
    send(socket, { type: 'snapshot', seq: store.seq, objects: store.objects });

    socket.on('message', (raw, isBinary) => {
      if (isBinary || !Buffer.isBuffer(raw)) {
        socket.close(1003, 'Nur Text-Nachrichten');
        return;
      }
      let parsed: ReturnType<typeof ClientMessage.safeParse>;
      try {
        parsed = ClientMessage.safeParse(JSON.parse(raw.toString('utf8')));
      } catch {
        socket.close(1003, 'Ungültiges JSON');
        return;
      }
      if (!parsed.success) {
        socket.close(1003, 'Ungültige Nachricht');
        return;
      }
      const message = parsed.data;
      if (message.type === 'action') {
        try {
          const { id } = store.dispatch(message.action, 'user');
          send(socket, { type: 'result', requestId: message.requestId, ok: true, id });
        } catch (error) {
          send(socket, {
            type: 'result',
            requestId: message.requestId,
            ok: false,
            error: errorMessage(error),
          });
        }
        return;
      }
      const { requestId, method, params } = message;
      void (async () => {
        try {
          if (!rpc) throw new RpcError('Anfragen werden nicht unterstützt');
          const result = await rpc(method, params);
          send(socket, { type: 'response', requestId, ok: true, result });
        } catch (error) {
          send(socket, { type: 'response', requestId, ok: false, error: errorMessage(error) });
        }
      })();
    });
  });

  return wss;
}

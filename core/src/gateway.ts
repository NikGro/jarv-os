import type { Server } from 'node:http';
import { ClientMessage, type ServerMessage } from '@jarvos/schema';
import { WebSocketServer, type WebSocket } from 'ws';
import { ActionError, type Store } from './store.js';

export const SYNC_PATH = '/sync';

/**
 * WebSocket-Sync: Jeder Client bekommt beim Verbinden einen Snapshot, danach nur noch
 * JSON-Patches. Änderungen kommen ausschließlich als Aktionen an.
 */
export function attachGateway(server: Server, store: Store): WebSocketServer {
  const wss = new WebSocketServer({ server, path: SYNC_PATH });

  const send = (socket: WebSocket, message: ServerMessage): void => {
    socket.send(JSON.stringify(message));
  };

  const broadcast = (message: ServerMessage): void => {
    const data = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === client.OPEN) client.send(data);
    }
  };

  const unsubscribe = store.subscribe(({ event, ops }) => {
    broadcast({ type: 'patch', seq: event.seq, ops });
  });
  wss.on('close', unsubscribe);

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
      const { requestId, action } = parsed.data;
      try {
        const { id } = store.dispatch(action, 'user');
        send(socket, { type: 'result', requestId, ok: true, id });
      } catch (error) {
        const known = error instanceof ActionError;
        if (!known) console.error('Aktion fehlgeschlagen', error);
        const message = known ? error.message : 'Interner Fehler';
        send(socket, { type: 'result', requestId, ok: false, error: message });
      }
    });
  });

  return wss;
}

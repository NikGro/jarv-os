import {
  ClientMessage,
  SYNC_PROTOCOL,
  UNAUTHORIZED_CLOSE_CODE,
  type PatchOperation,
  type ServerMessage,
  type Topic,
} from '@jarvos/schema';
import { WebSocketServer, type WebSocket } from 'ws';
import { AccessError, type Access, type Session } from './access.js';
import { AccountError } from './account.js';
import { authenticate } from './auth.js';
import type { Emitter } from './emitter.js';
import { LimitError } from './knowledge.js';
import { SkillsError } from './skills.js';
import { RpcError, type RpcHandler } from './rpc.js';
import { ConnectorError } from './connectors/http.js';
import { ActionError, type Store } from './store.js';
import { SpeechError } from './speech.js';
import { clientObject, isVisible, ownAction, visibleOps } from './visibility.js';
import { CatalogError } from './skill-catalog.js';
import { VaultError } from './vault.js';
import { WorkspaceError } from './workspace.js';

/** Nimmt das Sync-Protokoll an; der Anmelde-Token kann als zweites Protokoll mitkommen. */
export function syncProtocol(protocols: Set<string>): string | false {
  return protocols.has(SYNC_PROTOCOL) ? SYNC_PROTOCOL : false;
}

export interface GatewayOptions {
  /** Beantwortet Anfragen, die keine Objekte verändern. */
  rpc?: RpcHandler;
  /** Bereiche, deren Änderungen an alle Clients gemeldet werden. */
  topics?: Partial<Record<Topic, Emitter>>;
}

/** Fehler, deren Text der Client sehen darf. Alles andere wird als „Interner Fehler“ gemeldet. */
const userErrors = [
  ActionError,
  RpcError,
  LimitError,
  SkillsError,
  AccountError,
  AccessError,
  WorkspaceError,
  VaultError,
  SpeechError,
  ConnectorError,
  CatalogError,
];

function errorMessage(error: unknown): string {
  if (userErrors.some((type) => error instanceof type)) return (error as Error).message;
  console.error('Anfrage fehlgeschlagen', error);
  return 'Interner Fehler';
}

/**
 * WebSocket-Sync: Jeder angemeldete Client bekommt beim Verbinden einen Snapshot, danach
 * nur noch JSON-Patches. Änderungen kommen ausschließlich als Aktionen an. Ohne gültige
 * Sitzung schließt der Core die Verbindung mit `UNAUTHORIZED_CLOSE_CODE`, damit der Client
 * zur Anmeldung wechselt, statt es endlos erneut zu versuchen. Der HTTP-Server reicht
 * Verbindungen auf `SYNC_PATH` per `handleUpgrade` weiter.
 */
export function createGateway(
  store: Store,
  access: Access,
  { rpc, topics = {} }: GatewayOptions = {},
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, handleProtocols: syncProtocol });
  const sessions = new WeakMap<WebSocket, Session>();
  /** Die Objekte, die eine Verbindung kennt. */
  const known = new WeakMap<WebSocket, Set<string>>();

  const send = (socket: WebSocket, message: ServerMessage): void => {
    // Antworten auf Anfragen können eintreffen, nachdem der Client gegangen ist.
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };

  const broadcast = (message: ServerMessage): void => {
    const data = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === client.OPEN && sessions.has(client)) client.send(data);
    }
  };

  /** Jede Verbindung bekommt nur die Änderungen an Objekten, die ihre Person sehen darf. */
  const broadcastPatch = (seq: number, ops: PatchOperation[]): void => {
    if (access.resetRequired) return;
    for (const client of wss.clients) {
      const session = sessions.get(client);
      const ids = known.get(client);
      if (client.readyState !== client.OPEN || !session || !ids) continue;
      const visible = visibleOps(store, ops, session.accountId, ids);
      if (visible.length > 0) send(client, { type: 'patch', seq, ops: visible });
    }
  };

  /** Trennt Verbindungen, deren Sitzung abgemeldet wurde oder verfallen ist. */
  const dropRevoked = (): void => {
    for (const client of wss.clients) {
      const id = sessions.get(client)?.id;
      if (id && !access.isActive(id)) {
        sessions.delete(client);
        client.close(UNAUTHORIZED_CLOSE_CODE, 'Abgemeldet');
      }
    }
  };

  const unsubscribers = [
    store.subscribe(({ event, ops }) => {
      broadcastPatch(event.seq, ops);
    }),
    ...Object.entries(topics).map(([topic, emitter]) =>
      emitter.subscribe(() => {
        broadcast({ type: 'notify', topic: topic as Topic });
      }),
    ),
    access.changes.subscribe(dropRevoked),
  ];
  wss.on('close', () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  });

  wss.on('connection', (socket, request) => {
    const session = authenticate(access, request);
    if (!session) {
      socket.close(UNAUTHORIZED_CLOSE_CODE, 'Nicht angemeldet');
      return;
    }
    sessions.set(socket, session);
    const objects = access.resetRequired
      ? {}
      : Object.fromEntries(
          Object.entries(store.objects)
            .filter(([, object]) => isVisible(store, object, session.accountId))
            .map(([id, object]) => [id, clientObject(object)]),
        );
    known.set(socket, new Set(Object.keys(objects)));
    send(socket, { type: 'snapshot', seq: store.seq, objects });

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
          if (access.resetRequired) throw new RpcError('Ein Werksreset ist erforderlich.');
          const action = ownAction(store, message.action, session.accountId);
          const { id } = store.dispatch(action, 'user');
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
          const result = await rpc(method, params, {
            sessionId: session.id,
            accountId: session.accountId,
          });
          send(socket, { type: 'response', requestId, ok: true, result });
        } catch (error) {
          send(socket, { type: 'response', requestId, ok: false, error: errorMessage(error) });
        }
      })();
    });
  });

  return wss;
}

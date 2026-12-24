import {
  SYNC_PROTOCOL,
  TOKEN_PROTOCOL_PREFIX,
  UNAUTHORIZED_CLOSE_CODE,
  applyPatch,
  parsePointer,
  type Action,
  type ClientMessage,
  type JarvObject,
  type ObjectKind,
  type ObjectMap,
  type RpcMethod,
  type RpcParams,
  type RpcResults,
  type ServerMessage,
  type Topic,
} from '@jarvos/schema';

/** `unauthorized`: der Core verlangt eine Anmeldung; der Client versucht es erst nach `reconnect()` wieder. */
export type ConnectionStatus = 'connecting' | 'online' | 'offline' | 'unauthorized';

export interface ClientState {
  status: ConnectionStatus;
  seq: number;
  /** Von jedem Gespräch der jüngste Teil und was mit `loadOlder` dazukam. */
  objects: ObjectMap;
  /** Gespräche, zu denen der Core noch ältere Nachrichten hat. */
  older: readonly string[];
}

/** Was der Client von einer Verbindung braucht; ein WebSocket erfüllt es von selbst. */
export interface SyncSocket {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  addEventListener(type: 'close', listener: (event: { code: number }) => void): void;
}

/** `readyState` einer Verbindung, wie bei WebSocket. */
const SOCKET_CONNECTING = 0;
export const SOCKET_OPEN = 1;

/** So lange darf der Aufbau einer Verbindung dauern, bevor ein neuer Versuch besser ist. */
const CONNECT_TIMEOUT_MS = 10_000;

export interface ClientOptions {
  /** Wartezeit vor dem ersten Neuverbinden; verdoppelt sich bis `maxReconnectDelayMs`. */
  reconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  /** Token einer App-Sitzung. Im Browser trägt stattdessen das Cookie die Sitzung. */
  token?: string;
  /**
   * Baut die Verbindung selbst auf, z. B. durch den verschlüsselten Tunnel des
   * Projekt-Servers. Ohne öffnet der Client einen WebSocket zu `url`.
   */
  connect?: () => SyncSocket;
}

interface Pending {
  timer: ReturnType<typeof setTimeout>;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * Spiegelt den Zustand des Cores live. Der Client besitzt keinen eigenen Zustand:
 * Er übernimmt Snapshot und Patches und schickt Änderungen nur als Aktionen.
 */
export class JarvClient {
  #state: ClientState = { status: 'connecting', seq: 0, objects: {}, older: [] };
  readonly #listeners = new Set<(state: ClientState) => void>();
  readonly #topicListeners = new Set<(topic: Topic) => void>();
  readonly #pending = new Map<string, Pending>();
  readonly #loading = new Map<string, Promise<void>>();
  #socket: SyncSocket | undefined;
  #closed = false;
  #requestCounter = 0;
  #reconnectDelay: number;
  /** Der nächste Versuch, solange er noch aussteht. */
  #retry: ReturnType<typeof setTimeout> | undefined;
  readonly #options: Required<Omit<ClientOptions, 'token' | 'connect'>>;
  readonly #open: () => SyncSocket;

  constructor(
    private readonly url: string,
    options: ClientOptions = {},
  ) {
    const { token, connect, ...timing } = options;
    this.#options = { reconnectDelayMs: 500, maxReconnectDelayMs: 10_000, ...timing };
    const protocols = token ? [SYNC_PROTOCOL, TOKEN_PROTOCOL_PREFIX + token] : [SYNC_PROTOCOL];
    this.#open = connect ?? (() => new WebSocket(this.url, protocols));
    this.#reconnectDelay = this.#options.reconnectDelayMs;
    this.#connect();
  }

  get state(): ClientState {
    return this.#state;
  }

  /** Meldet jede Zustandsänderung. Gibt eine Funktion zum Abmelden zurück. */
  subscribe(listener: (state: ClientState) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Meldet, wenn sich ein Bereich außerhalb der Objekte geändert hat (z. B. die Skills). */
  onNotify(listener: (topic: Topic) => void): () => void {
    this.#topicListeners.add(listener);
    return () => this.#topicListeners.delete(listener);
  }

  /** Schickt eine Aktion und liefert die Kennung des betroffenen Objekts. */
  dispatch(action: Action): Promise<string> {
    return this.#send((requestId) => ({ type: 'action', requestId, action })) as Promise<string>;
  }

  /** Stellt eine Anfrage, die keine Objekte verändert, z. B. einen Skill lesen. */
  request<M extends RpcMethod>(method: M, params: RpcParams<M>): Promise<RpcResults[M]> {
    return this.#send((requestId) => ({ type: 'request', requestId, method, params })) as Promise<
      RpcResults[M]
    >;
  }

  /** Lädt ältere Nachrichten eines Gesprächs nach, mit `until` mindestens bis zu dieser. */
  loadOlder(conversationId: string, until?: string): Promise<void> {
    const running = this.#loading.get(conversationId);
    if (running) return until ? running.then(() => this.loadOlder(conversationId, until)) : running;
    if (until && until in this.#state.objects) return Promise.resolve();
    const before = objectsOfKind(this.#state.objects, 'message').find(
      ({ data }) => data.conversationId === conversationId,
    )?.id;
    if (!before || !this.#state.older.includes(conversationId)) return Promise.resolve();
    const loading = this.request('chat.history', { conversationId, before, until })
      .then((page) => {
        this.#update({
          objects: { ...page.objects, ...this.#state.objects },
          older: page.older
            ? this.#state.older
            : this.#state.older.filter((id) => id !== conversationId),
        });
      })
      .finally(() => this.#loading.delete(conversationId));
    this.#loading.set(conversationId, loading);
    return loading;
  }

  #send(build: (requestId: string) => ClientMessage): Promise<unknown> {
    const socket = this.#socket;
    if (!socket || socket.readyState !== SOCKET_OPEN) {
      return Promise.reject(new Error('Keine Verbindung zum Core'));
    }
    const requestId = `r${String(++this.#requestCounter)}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestId);
        reject(
          new Error('Keine Bestätigung vom Core. Vor dem Wiederholen den aktuellen Stand prüfen.'),
        );
      }, 120000);
      this.#pending.set(requestId, { resolve, reject, timer });
      try {
        socket.send(JSON.stringify(build(requestId)));
      } catch (error) {
        this.#pending.delete(requestId);
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error('Anfrage fehlgeschlagen'));
      }
    });
  }

  /** Jemand sieht wieder hin, oder das Netz ist zurück: nicht erst den nächsten Versuch abwarten. */
  wake(): void {
    this.#reconnectDelay = this.#options.reconnectDelayMs;
    if (this.#retry === undefined) return;
    clearTimeout(this.#retry);
    this.#connect();
  }

  close(): void {
    this.#closed = true;
    clearTimeout(this.#retry);
    this.#retry = undefined;
    this.#socket?.close();
  }

  /** Verbindet nach einer Anmeldung erneut. */
  reconnect(): void {
    if (this.#closed || this.#state.status !== 'unauthorized') return;
    this.#reconnectDelay = this.#options.reconnectDelayMs;
    this.#update({ status: 'connecting' });
    this.#connect();
  }

  #connect(): void {
    this.#retry = undefined;
    const socket = this.#open();
    this.#socket = socket;
    const timeout = setTimeout(() => {
      if (socket.readyState === SOCKET_CONNECTING) socket.close();
    }, CONNECT_TIMEOUT_MS);
    socket.addEventListener('message', (event: { data: unknown }) => {
      this.#handle(JSON.parse(String(event.data)) as ServerMessage);
    });
    socket.addEventListener('close', (event: { code: number }) => {
      clearTimeout(timeout);
      this.#rejectPending(new Error('Verbindung zum Core getrennt'));
      if (event.code === UNAUTHORIZED_CLOSE_CODE && !this.#closed) {
        // Ohne Anmeldung hilft erneutes Verbinden nicht; die Objekte gehören niemandem mehr.
        this.#update({ status: 'unauthorized', seq: 0, objects: {}, older: [] });
        return;
      }
      this.#update({ status: this.#closed ? 'offline' : 'connecting' });
      if (!this.#closed) {
        this.#retry = setTimeout(() => {
          this.#connect();
        }, this.#reconnectDelay);
        this.#reconnectDelay = Math.min(
          this.#reconnectDelay * 2,
          this.#options.maxReconnectDelayMs,
        );
      }
    });
  }

  #handle(message: ServerMessage): void {
    switch (message.type) {
      case 'snapshot':
        this.#reconnectDelay = this.#options.reconnectDelayMs;
        this.#update({ status: 'online', seq: message.seq, ...withLoaded(this.#state, message) });
        break;
      case 'patch':
        this.#update({
          seq: message.seq,
          objects: applyPatch(
            this.#state.objects,
            // Änderungen an älteren Nachrichten, die hier nicht geladen sind, gehen vorbei.
            message.ops.filter(({ path }) => {
              const [id = '', ...rest] = parsePointer(path);
              return rest.length === 0 || id in this.#state.objects;
            }),
          ),
        });
        break;
      case 'result':
      case 'response': {
        const pending = this.#pending.get(message.requestId);
        this.#pending.delete(message.requestId);
        clearTimeout(pending?.timer);
        if (!message.ok) pending?.reject(new Error(message.error));
        else pending?.resolve(message.type === 'result' ? message.id : message.result);
        break;
      }
      case 'notify':
        for (const listener of this.#topicListeners) listener(message.topic);
        break;
    }
  }

  #rejectPending(error: Error): void {
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.#pending.clear();
  }

  #update(changes: Partial<ClientState>): void {
    this.#state = { ...this.#state, ...changes };
    for (const listener of this.#listeners) listener(this.#state);
  }
}

/** Was der Snapshot nur für den jüngsten Teil eines Gesprächs enthält. */
const historyKinds = new Set<ObjectKind>(['message', 'approval', 'secret_request', 'file']);

/**
 * Ein neuer Snapshot, ergänzt um nachgeladene ältere Nachrichten, damit ein Neuverbinden
 * niemanden aus dem Verlauf wirft. Sie bleiben nur, wo sie lückenlos an den Snapshot anschließen.
 */
function withLoaded(
  before: ClientState,
  { objects, older }: Pick<ClientState, 'objects' | 'older'>,
): Pick<ClientState, 'objects' | 'older'> {
  const starts = new Map<string, string>();
  for (const { id, createdAt, data } of objectsOfKind(objects, 'message')) {
    if (!starts.has(data.conversationId) && older.includes(data.conversationId))
      starts.set(data.conversationId, id in before.objects ? createdAt : '');
  }
  const kept = Object.entries(before.objects).filter(([, { kind, createdAt, data }]) => {
    if (!historyKinds.has(kind)) return false;
    const start = 'conversationId' in data && starts.get(data.conversationId);
    return start && createdAt <= start;
  });
  if (kept.length === 0) return { objects, older };
  const extended = new Set(
    kept.map(([, { data }]) => ('conversationId' in data ? data.conversationId : null)),
  );
  return {
    objects: { ...Object.fromEntries(kept), ...objects },
    older: older.filter((id) => !extended.has(id) || before.older.includes(id)),
  };
}

/** Alle Objekte einer Art, nach Erstellungszeit sortiert. */
export function objectsOfKind<K extends ObjectKind>(objects: ObjectMap, kind: K): JarvObject<K>[] {
  return Object.values(objects)
    .filter((object): object is JarvObject<K> => object.kind === kind)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

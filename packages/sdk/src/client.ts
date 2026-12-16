import {
  applyPatch,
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

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export interface ClientState {
  status: ConnectionStatus;
  seq: number;
  objects: ObjectMap;
}

export interface ClientOptions {
  /** Wartezeit vor dem ersten Neuverbinden; verdoppelt sich bis `maxReconnectDelayMs`. */
  reconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * Spiegelt den Zustand des Cores live. Der Client besitzt keinen eigenen Zustand:
 * Er übernimmt Snapshot und Patches und schickt Änderungen nur als Aktionen.
 */
export class JarvClient {
  #state: ClientState = { status: 'connecting', seq: 0, objects: {} };
  readonly #listeners = new Set<(state: ClientState) => void>();
  readonly #topicListeners = new Set<(topic: Topic) => void>();
  readonly #pending = new Map<string, Pending>();
  #socket: WebSocket | undefined;
  #closed = false;
  #requestCounter = 0;
  #reconnectDelay: number;
  readonly #options: Required<ClientOptions>;

  constructor(
    private readonly url: string,
    options: ClientOptions = {},
  ) {
    this.#options = { reconnectDelayMs: 500, maxReconnectDelayMs: 10_000, ...options };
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

  /** Meldet, wenn sich ein Bereich außerhalb der Objekte geändert hat (z. B. das Notizbuch). */
  onNotify(listener: (topic: Topic) => void): () => void {
    this.#topicListeners.add(listener);
    return () => this.#topicListeners.delete(listener);
  }

  /** Schickt eine Aktion und liefert die Kennung des betroffenen Objekts. */
  dispatch(action: Action): Promise<string> {
    return this.#send((requestId) => ({ type: 'action', requestId, action })) as Promise<string>;
  }

  /** Stellt eine Anfrage, die keine Objekte verändert, z. B. das Notizbuch lesen. */
  request<M extends RpcMethod>(method: M, params: RpcParams<M>): Promise<RpcResults[M]> {
    return this.#send((requestId) => ({ type: 'request', requestId, method, params })) as Promise<
      RpcResults[M]
    >;
  }

  #send(build: (requestId: string) => ClientMessage): Promise<unknown> {
    const socket = this.#socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Keine Verbindung zum Core'));
    }
    const requestId = `r${String(++this.#requestCounter)}`;
    return new Promise((resolve, reject) => {
      this.#pending.set(requestId, { resolve, reject });
      socket.send(JSON.stringify(build(requestId)));
    });
  }

  close(): void {
    this.#closed = true;
    this.#socket?.close();
  }

  #connect(): void {
    const socket = new WebSocket(this.url);
    this.#socket = socket;
    socket.addEventListener('message', (event: { data: unknown }) => {
      this.#handle(JSON.parse(String(event.data)) as ServerMessage);
    });
    socket.addEventListener('close', () => {
      this.#rejectPending(new Error('Verbindung zum Core getrennt'));
      this.#update({ status: this.#closed ? 'offline' : 'connecting' });
      if (!this.#closed) {
        setTimeout(() => {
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
        this.#update({ status: 'online', seq: message.seq, objects: message.objects });
        break;
      case 'patch':
        this.#update({
          seq: message.seq,
          objects: applyPatch(this.#state.objects, message.ops),
        });
        break;
      case 'result':
      case 'response': {
        const pending = this.#pending.get(message.requestId);
        this.#pending.delete(message.requestId);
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
    for (const pending of this.#pending.values()) pending.reject(error);
    this.#pending.clear();
  }

  #update(changes: Partial<ClientState>): void {
    this.#state = { ...this.#state, ...changes };
    for (const listener of this.#listeners) listener(this.#state);
  }
}

/** Alle Objekte einer Art, nach Erstellungszeit sortiert. */
export function objectsOfKind<K extends ObjectKind>(objects: ObjectMap, kind: K): JarvObject<K>[] {
  return Object.values(objects)
    .filter((object): object is JarvObject<K> => object.kind === kind)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

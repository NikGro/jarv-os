import {
  SYNC_PROTOCOL,
  TOKEN_PROTOCOL_PREFIX,
  UNAUTHORIZED_CLOSE_CODE,
  applyPatch,
  type Action,
  type ClientMessage,
  type ClientObject,
  type ObjectKind,
  type ClientObjectMap,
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
  objects: ClientObjectMap;
}

/** Was der Client von einer Verbindung braucht; ein WebSocket erfüllt es von selbst. */
export interface SyncSocket {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  addEventListener(type: 'close', listener: (event: { code: number }) => void): void;
}

/** `readyState` einer offenen Verbindung, wie bei WebSocket. */
export const SOCKET_OPEN = 1;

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
  #state: ClientState = { status: 'connecting', seq: 0, objects: {} };
  readonly #listeners = new Set<(state: ClientState) => void>();
  readonly #topicListeners = new Set<(topic: Topic) => void>();
  readonly #pending = new Map<string, Pending>();
  #socket: SyncSocket | undefined;
  #closed = false;
  #requestCounter = 0;
  #reconnectDelay: number;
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

  close(): void {
    this.#closed = true;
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
    const socket = this.#open();
    this.#socket = socket;
    socket.addEventListener('message', (event: { data: unknown }) => {
      this.#handle(JSON.parse(String(event.data)) as ServerMessage);
    });
    socket.addEventListener('close', (event: { code: number }) => {
      this.#rejectPending(new Error('Verbindung zum Core getrennt'));
      if (event.code === UNAUTHORIZED_CLOSE_CODE && !this.#closed) {
        // Ohne Anmeldung hilft erneutes Verbinden nicht; die Objekte gehören niemandem mehr.
        this.#update({ status: 'unauthorized', seq: 0, objects: {} });
        return;
      }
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

/** Alle Objekte einer Art, nach Erstellungszeit sortiert. */
export function objectsOfKind<K extends ObjectKind>(
  objects: ClientObjectMap,
  kind: K,
): ClientObject<K>[] {
  return Object.values(objects)
    .filter((object): object is ClientObject<K> => object.kind === kind)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

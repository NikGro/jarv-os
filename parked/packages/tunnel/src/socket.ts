import { RELAY_CLIENT_PATH, TunnelReply, type TunnelRequest } from './protocol.js';
import { startClientHandshake, type TunnelSession } from './session.js';

export interface TunnelTarget {
  /** Basisadresse des Projekt-Servers, z. B. `wss://relay.example.org`. */
  relay: string;
  deviceId: string;
  /** Öffentlicher Schlüssel des Geräts aus dem QR-Code. */
  publicKey: Uint8Array;
}

type Listener<E> = (event: E) => void;

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;
/** Schließcode, wenn der Tunnel selbst scheitert (z. B. das Gerät weist sich nicht aus). */
export const TUNNEL_FAILED_CODE = 4500;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function parseReply(text: string): TunnelReply | undefined {
  if (!text.startsWith('{"type":"tunnel.')) return undefined;
  const result = TunnelReply.safeParse(JSON.parse(text));
  return result.success ? result.data : undefined;
}

/**
 * Ein verschlüsselter Tunnel durch den Projekt-Server, der sich wie ein WebSocket benimmt:
 * `open`, sobald der Handschlag steht und die Anfrage gestellt ist; `message` mit Klartext;
 * `close` mit dem Code, mit dem das Gerät den Sync beendet hat (z. B. 4401).
 * Läuft überall, wo es einen WebSocket gibt: Browser, React Native, Node.js.
 */
export class TunnelSocket {
  readyState = CONNECTING;
  readonly #socket: WebSocket;
  #session: TunnelSession | undefined;
  readonly #listeners = {
    open: new Set<Listener<object>>(),
    message: new Set<Listener<{ data: string }>>(),
    close: new Set<Listener<{ code: number }>>(),
  };

  constructor(target: TunnelTarget, request: TunnelRequest) {
    const url = `${target.relay.replace(/\/+$/, '')}${RELAY_CLIENT_PATH}${target.deviceId}`;
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    this.#socket = socket;
    const handshake = startClientHandshake(target.publicKey);

    socket.addEventListener('open', () => {
      socket.send(handshake.hello);
    });
    socket.addEventListener('message', (event: MessageEvent) => {
      // Der Projekt-Server schickt nur Binärnachrichten. `instanceof ArrayBuffer` versagt,
      // wenn der WebSocket aus einem anderen Realm stammt (z. B. undici in Node.js).
      if (typeof event.data === 'string') return;
      const payload = new Uint8Array(event.data as ArrayBuffer);
      try {
        if (!this.#session) {
          this.#session = handshake.finish(payload);
          this.readyState = OPEN;
          this.send(JSON.stringify(request));
          for (const listener of this.#listeners.open) listener({});
          return;
        }
        const text = decoder.decode(this.#session.open(payload));
        const reply = parseReply(text);
        if (reply?.type === 'tunnel.closed') {
          this.#finish(reply.code);
          return;
        }
        for (const listener of this.#listeners.message) listener({ data: text });
      } catch {
        this.#finish(TUNNEL_FAILED_CODE);
      }
    });
    socket.addEventListener('close', (event: CloseEvent) => {
      this.#finish(event.code);
    });
  }

  addEventListener(type: 'open', listener: Listener<object>): void;
  addEventListener(type: 'message', listener: Listener<{ data: string }>): void;
  addEventListener(type: 'close', listener: Listener<{ code: number }>): void;
  addEventListener(type: 'open' | 'message' | 'close', listener: Listener<never>): void {
    (this.#listeners[type] as Set<Listener<never>>).add(listener);
  }

  send(text: string): void {
    if (this.readyState !== OPEN || !this.#session) throw new Error('Tunnel ist nicht offen');
    this.#socket.send(this.#session.seal(encoder.encode(text)));
  }

  close(): void {
    this.#finish(1000);
  }

  #finish(code: number): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.#socket.close();
    for (const listener of this.#listeners.close) listener({ code });
  }
}

/** Tauscht den Einmal-Code aus dem QR-Code durch den Tunnel gegen ein Sitzungs-Token. */
export function pairThroughTunnel(
  target: TunnelTarget,
  code: string,
  name: string,
  timeoutMs = 15_000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = new TunnelSocket(target, { type: 'pair', code, name });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('Das Gerät antwortet nicht.'));
    }, timeoutMs);
    socket.addEventListener('message', ({ data }) => {
      const reply = parseReply(data);
      if (!reply) return;
      clearTimeout(timer);
      if (reply.type === 'tunnel.paired') resolve(reply.token);
      else reject(new Error(reply.type === 'tunnel.error' ? reply.message : 'Unerwartet'));
      socket.close();
    });
    socket.addEventListener('close', ({ code: closeCode }) => {
      clearTimeout(timer);
      reject(new Error(`Verbindung beendet (${String(closeCode)})`));
    });
  });
}

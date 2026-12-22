import { Duplex } from 'node:stream';
import {
  acceptHandshake,
  decodeStreamFrame,
  encodeStreamFrame,
  STREAM_CHUNK,
  STREAM_WINDOW,
  StreamKind,
  type DeviceKey,
  type TunnelSession,
} from '@jarvos/tunnel';

/** So viele Verbindungen darf eine App gleichzeitig offen halten. */
const MAX_STREAMS = 64;

type Send = (kind: number, payload: Uint8Array) => void;

/** Eine Verbindung der App im Tunnel; der Webserver behandelt sie wie eine aus dem Netz. */
class TunnelStream extends Duplex {
  readonly #sendFrame: Send;
  /** So viel darf noch hinaus, bis die App den Empfang bestätigt. */
  #window = STREAM_WINDOW;
  /** Was noch auf Platz im Fenster wartet. */
  #waiting: { chunk: Uint8Array; done: () => void } | null = null;
  /** Empfangenes, das noch nicht bestätigt ist. */
  #received = 0;

  constructor(sendFrame: Send) {
    super({ allowHalfOpen: false });
    this.#sendFrame = sendFrame;
  }

  receive(bytes: Uint8Array): void {
    this.#received += bytes.length;
    if (this.#received > STREAM_WINDOW) this.destroy();
    else this.push(bytes);
  }

  credit(bytes: number): void {
    this.#window += bytes;
    this.#flush();
  }

  override _read(): void {
    if (this.#received === 0) return;
    const count = new Uint8Array(4);
    new DataView(count.buffer).setUint32(0, this.#received);
    this.#received = 0;
    this.#sendFrame(StreamKind.credit, count);
  }

  override _write(chunk: Buffer, _encoding: BufferEncoding, done: () => void): void {
    this.#waiting = { chunk, done };
    this.#flush();
  }

  override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    this.#waiting = null;
    this.#sendFrame(StreamKind.end, new Uint8Array());
    callback(error);
  }

  #flush(): void {
    while (this.#waiting && this.#window > 0) {
      const { chunk, done } = this.#waiting;
      const size = Math.min(chunk.length, this.#window, STREAM_CHUNK);
      this.#window -= size;
      this.#sendFrame(StreamKind.data, chunk.subarray(0, size));
      if (size < chunk.length) {
        this.#waiting.chunk = chunk.subarray(size);
      } else {
        this.#waiting = null;
        done();
      }
    }
  }
}

export interface TunnelOptions {
  key: DeviceKey;
  /** Schickt eine Nachricht an die App. */
  send: (message: Uint8Array) => void;
  /** Trennt die App. */
  close: () => void;
  /** Übergibt eine neue Verbindung der App dem Webserver. */
  accept: (stream: Duplex) => void;
}

/**
 * Die Geräteseite des Tunnels einer App, egal ob sie im Heimnetz oder über den Projekt-Server
 * kommt: beantwortet den Handschlag und reicht ihre Verbindungen an den Webserver weiter.
 */
export class Tunnel {
  #session: TunnelSession | undefined;
  readonly #streams = new Map<number, TunnelStream>();

  constructor(private readonly options: TunnelOptions) {}

  receive(message: Uint8Array): void {
    try {
      if (this.#session) this.#onFrame(this.#session.open(message));
      else {
        const { reply, session } = acceptHandshake(this.options.key, message);
        this.#session = session;
        this.options.send(reply);
      }
    } catch {
      this.options.close();
    }
  }

  /** Beendet alle Verbindungen, wenn die App weg ist. */
  destroy(): void {
    this.#session = undefined;
    for (const stream of this.#streams.values()) stream.destroy();
  }

  #onFrame(message: Uint8Array): void {
    const { stream: id, kind, payload } = decodeStreamFrame(message);
    let stream = this.#streams.get(id);
    switch (kind) {
      case StreamKind.data:
        stream ??= this.#open(id);
        stream.receive(payload);
        return;
      case StreamKind.credit:
        stream?.credit(new DataView(payload.buffer, payload.byteOffset, 4).getUint32(0));
        return;
      case StreamKind.end:
        this.#streams.delete(id);
        stream?.destroy();
    }
  }

  #open(id: number): TunnelStream {
    if (this.#streams.size >= MAX_STREAMS) throw new Error('Zu viele Verbindungen');
    const stream = new TunnelStream((kind, payload) => {
      if (kind === StreamKind.end && !this.#streams.delete(id)) return;
      if (this.#session) {
        this.options.send(this.#session.seal(encodeStreamFrame({ stream: id, kind, payload })));
      }
    });
    // Fehler einer Verbindung beenden nur sie selbst.
    stream.on('error', () => undefined);
    this.#streams.set(id, stream);
    this.options.accept(stream);
    return stream;
  }
}

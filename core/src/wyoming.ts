import { connect, type Socket } from 'node:net';

/**
 * Ein Ereignis des Wyoming-Protokolls (Home Assistant): eine JSON-Zeile als Kopf, danach
 * optional weitere Daten als JSON und eine binäre Nutzlast, z. B. Audio.
 */
export interface WyomingEvent {
  type: string;
  data: Record<string, unknown>;
  payload?: Buffer | undefined;
}

export class WyomingError extends Error {}

/** Kodiert ein Ereignis so, wie Wyoming-Dienste es lesen. */
export function encodeEvent({ type, data, payload }: WyomingEvent): Buffer {
  const body = Buffer.from(JSON.stringify(data));
  const header: Record<string, unknown> = { type, version: '1.0.0', data_length: body.length };
  if (payload?.length) header.payload_length = payload.length;
  return Buffer.concat([
    Buffer.from(`${JSON.stringify(header)}\n`),
    body,
    payload ?? Buffer.alloc(0),
  ]);
}

/** Liest Ereignisse aus einem Datenstrom, auch wenn sie in beliebigen Stücken ankommen. */
export class EventReader {
  #buffer = Buffer.alloc(0);

  push(chunk: Buffer): WyomingEvent[] {
    this.#buffer = Buffer.concat([this.#buffer, chunk]);
    const events: WyomingEvent[] = [];
    for (;;) {
      const newline = this.#buffer.indexOf(10);
      if (newline < 0) return events;
      const header = JSON.parse(this.#buffer.subarray(0, newline).toString('utf8')) as {
        type: string;
        data?: Record<string, unknown>;
        data_length?: number;
        payload_length?: number;
      };
      const dataLength = header.data_length ?? 0;
      const payloadLength = header.payload_length ?? 0;
      const end = newline + 1 + dataLength + payloadLength;
      if (this.#buffer.length < end) return events;
      const dataStart = newline + 1;
      const data = {
        ...header.data,
        ...(dataLength > 0
          ? (JSON.parse(
              this.#buffer.subarray(dataStart, dataStart + dataLength).toString('utf8'),
            ) as Record<string, unknown>)
          : {}),
      };
      const payload =
        payloadLength > 0
          ? Buffer.from(this.#buffer.subarray(dataStart + dataLength, end))
          : undefined;
      events.push({ type: header.type, data, payload });
      this.#buffer = this.#buffer.subarray(end);
    }
  }
}

/** Eine Adresse wie `tcp://whisper:10300`. */
export function parseWyomingUrl(url: string): { host: string; port: number } {
  const parsed = new URL(url);
  if (parsed.protocol !== 'tcp:' || !parsed.port) {
    throw new Error(`Ungültige Wyoming-Adresse: ${url}`);
  }
  return { host: parsed.hostname, port: Number(parsed.port) };
}

/**
 * Schickt Ereignisse an einen Wyoming-Dienst und sammelt die Antworten, bis `done` ein
 * Ereignis als letztes erkennt. Jede Anfrage bekommt eine eigene Verbindung.
 */
export function exchange(
  url: string,
  events: readonly WyomingEvent[],
  done: (event: WyomingEvent) => boolean,
  timeoutMs: number,
): Promise<WyomingEvent[]> {
  const { host, port } = parseWyomingUrl(url);
  return new Promise((resolve, reject) => {
    const received: WyomingEvent[] = [];
    const reader = new EventReader();
    const socket: Socket = connect({ host, port });
    const fail = (message: string) => {
      socket.destroy();
      reject(new WyomingError(message));
    };
    socket.setTimeout(timeoutMs, () => {
      fail('Zeitüberschreitung');
    });
    socket.on('connect', () => {
      for (const event of events) socket.write(encodeEvent(event));
    });
    socket.on('data', (chunk: Buffer) => {
      let parsed: WyomingEvent[];
      try {
        parsed = reader.push(chunk);
      } catch {
        fail('Ungültige Antwort');
        return;
      }
      for (const event of parsed) {
        if (event.type === 'error') {
          fail(typeof event.data.text === 'string' ? event.data.text : 'Fehler im Sprachdienst');
          return;
        }
        received.push(event);
        if (done(event)) {
          socket.end();
          resolve(received);
          return;
        }
      }
    });
    socket.on('error', () => {
      fail('Nicht erreichbar');
    });
    socket.on('close', () => {
      reject(new WyomingError('Verbindung beendet'));
    });
  });
}

/**
 * Im Tunnel laufen beliebig viele Verbindungen der App nebeneinander, jede ein einfacher
 * Bytestrom zum Webserver des Cores. Eine Nachricht: 4 Byte Nummer, 1 Byte Art, Nutzlast.
 */
export const StreamKind = {
  /** Bytes; die erste Nachricht einer neuen Nummer öffnet die Verbindung. */
  data: 0,
  /** Die Verbindung ist zu, in beide Richtungen. */
  end: 1,
  /** So viele Bytes (4 Byte) hat die Gegenseite verarbeitet; erst dann darf Neues kommen. */
  credit: 2,
} as const;

/** So viele Bytes dürfen je Verbindung unterwegs sein, ohne dass die Gegenseite sie bestätigt. */
export const STREAM_WINDOW = 256 * 1024;
/** Größte Nutzlast einer Nachricht. */
export const STREAM_CHUNK = 32 * 1024;

export interface StreamFrame {
  stream: number;
  kind: number;
  payload: Uint8Array;
}

export function encodeStreamFrame({ stream, kind, payload }: StreamFrame): Uint8Array {
  const frame = new Uint8Array(5 + payload.length);
  new DataView(frame.buffer).setUint32(0, stream);
  frame[4] = kind;
  frame.set(payload, 5);
  return frame;
}

export function decodeStreamFrame(frame: Uint8Array): StreamFrame {
  const kind = frame[4];
  if (kind === undefined) throw new Error('Rahmen ist zu kurz');
  const stream = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(0);
  return { stream, kind, payload: frame.subarray(5) };
}

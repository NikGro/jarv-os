import { z } from 'zod';

/**
 * Das Protokoll des Projekt-Servers. Er reicht nur weiter und sieht nichts als
 * verschlüsselte Bytes.
 *
 * - Ein Gerät verbindet sich ausgehend mit `RELAY_DEVICE_PATH`, beantwortet die
 *   Herausforderung mit seiner Unterschrift und bekommt dann für jede App einen Kanal.
 *   Daten laufen als Binärnachricht: 4 Byte Kanalnummer, dann die Nutzlast.
 * - Eine App verbindet sich mit `RELAY_CLIENT_PATH` + Gerätekennung; jede Binärnachricht
 *   ist eine Nutzlast ihres Kanals.
 */
export const RELAY_DEVICE_PATH = '/device';
export const RELAY_CLIENT_PATH = '/connect/';
/** Hier nimmt das Gerät selbst den Tunnel einer App an, die im Heimnetz ist. */
export const TUNNEL_PATH = '/tunnel';
/** Größte Nachricht, die der Projekt-Server weiterreicht. */
export const RELAY_MAX_PAYLOAD = 1024 * 1024;

/** Schließcodes des Projekt-Servers. */
export const RelayCloseCode = {
  /** Das Gerät ist gerade nicht verbunden. */
  deviceOffline: 4404,
  /** Dasselbe Gerät hat sich neu verbunden; die alte Verbindung weicht. */
  replaced: 4409,
  /** Zu viele Apps auf einmal für dieses Gerät. */
  tooMany: 4429,
  /** Das Gerät hat sich nicht ausgewiesen. */
  unauthorized: 4401,
} as const;

/** Steuernachrichten zwischen Projekt-Server und Gerät (Text, JSON). */
export const RelayToDevice = z.discriminatedUnion('type', [
  z.object({ type: z.literal('challenge'), nonce: z.string() }),
  z.object({ type: z.literal('ready'), deviceId: z.string() }),
  z.object({ type: z.literal('open'), channel: z.number().int().nonnegative() }),
  z.object({ type: z.literal('close'), channel: z.number().int().nonnegative() }),
]);
export type RelayToDevice = z.infer<typeof RelayToDevice>;

export const DeviceToRelay = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), publicKey: z.string(), signature: z.string() }),
  z.object({ type: z.literal('close'), channel: z.number().int().nonnegative() }),
]);
export type DeviceToRelay = z.infer<typeof DeviceToRelay>;

export function encodeFrame(channel: number, payload: Uint8Array): Uint8Array {
  const frame = new Uint8Array(4 + payload.length);
  new DataView(frame.buffer).setUint32(0, channel);
  frame.set(payload, 4);
  return frame;
}

export function decodeFrame(frame: Uint8Array): { channel: number; payload: Uint8Array } {
  if (frame.length < 4) throw new Error('Rahmen ist zu kurz');
  const channel = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(0);
  return { channel, payload: frame.subarray(4) };
}

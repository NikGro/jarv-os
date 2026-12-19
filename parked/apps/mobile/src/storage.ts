import * as SecureStore from 'expo-secure-store';

/** Alles, was die App über ihr Jarv-OS-Gerät weiß; liegt im Schlüsselbund. */
export interface Pairing {
  /** Öffentlicher Schlüssel des Geräts (Base64url) aus dem QR-Code. */
  publicKey: string;
  deviceId: string;
  local: string | null;
  relay: string | null;
  token: string;
}

const PAIRING = 'jarvos.pairing';
const ANNOUNCED = 'jarvos.announced';
// Auch die Hintergrundabfrage muss lesen können, solange das Handy gesperrt ist.
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function loadPairing(): Promise<Pairing | null> {
  const text = await SecureStore.getItemAsync(PAIRING, options);
  return text ? (JSON.parse(text) as Pairing) : null;
}

export async function savePairing(pairing: Pairing): Promise<void> {
  await SecureStore.setItemAsync(PAIRING, JSON.stringify(pairing), options);
  await markAnnounced(new Date().toISOString());
}

export async function clearPairing(): Promise<void> {
  await SecureStore.deleteItemAsync(PAIRING, options);
  await SecureStore.deleteItemAsync(ANNOUNCED, options);
}

/** Bis zu welchem Zeitpunkt Nachrichten schon als Mitteilung gemeldet oder gesehen wurden. */
export async function announcedUntil(): Promise<string> {
  return (await SecureStore.getItemAsync(ANNOUNCED, options)) ?? '';
}

export async function markAnnounced(until: string): Promise<void> {
  if (until > (await announcedUntil())) await SecureStore.setItemAsync(ANNOUNCED, until, options);
}

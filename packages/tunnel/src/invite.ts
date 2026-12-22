import { toBase64Url } from './bytes.js';
import { deviceIdOf, tunnelKeyOf } from './keys.js';

export interface Invite {
  /** Öffentlicher Schlüssel des Geräts. */
  publicKey: Uint8Array;
  /** Adresse im Heimnetz, z. B. `http://jarv-os.local`. */
  local: string | null;
  /** Projekt-Server für unterwegs, z. B. `https://relay.example.org`. */
  relay: string | null;
}

/**
 * Der Link im QR-Code, mit dem die App das Gerät findet. Er enthält kein Geheimnis: Die App
 * erkennt damit nur das echte Gerät; anmelden muss man sich danach wie im Browser.
 */
export function encodeInvite({ publicKey, local, relay }: Invite): string {
  const params = new URLSearchParams({
    k: toBase64Url(tunnelKeyOf(publicKey)),
    d: deviceIdOf(publicKey),
  });
  if (local) params.set('l', local);
  if (relay) params.set('r', relay);
  return `jarvos://pair?${params.toString()}`;
}

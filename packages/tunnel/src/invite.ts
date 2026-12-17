import { fromBase64Url, toBase64Url } from './bytes.js';

/** Der Anfang der Kopplungs-Links; die App öffnet sie. */
export const INVITE_PREFIX = 'jarvos://pair?';

/** Was der QR-Code der Kopplung enthält. */
export interface Invite {
  /** Öffentlicher Schlüssel des Geräts. */
  publicKey: Uint8Array;
  /** Einmal-Code, gegen den das Gerät ein Sitzungs-Token ausgibt. */
  code: string;
  /** Adresse im Heimnetz, z. B. `http://jarv-os.local:8040`. */
  local: string | null;
  /** Projekt-Server für unterwegs, z. B. `wss://relay.example.org`. */
  relay: string | null;
}

// Bewusst ohne `URL`: In React Native fehlen Teile davon.
const LOCAL = /^https?:\/\/[^\s/?#]+$/;
const RELAY = /^wss?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/;

export function encodeInvite(invite: Invite): string {
  const params: [string, string][] = [
    ['k', toBase64Url(invite.publicKey)],
    ['c', invite.code],
  ];
  if (invite.local) params.push(['l', invite.local]);
  if (invite.relay) params.push(['r', invite.relay]);
  return INVITE_PREFIX + params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

/** Liest einen Kopplungs-Link; `null`, wenn er nicht passt. */
export function decodeInvite(link: string): Invite | null {
  if (!link.startsWith(INVITE_PREFIX)) return null;
  const params = new Map<string, string>();
  try {
    for (const pair of link.slice(INVITE_PREFIX.length).split('&')) {
      const index = pair.indexOf('=');
      if (index > 0) params.set(pair.slice(0, index), decodeURIComponent(pair.slice(index + 1)));
    }
    const key = params.get('k');
    const code = params.get('c');
    const local = params.get('l') ?? null;
    const relay = params.get('r') ?? null;
    if (!key || !code) return null;
    const publicKey = fromBase64Url(key);
    if (publicKey.length !== 32) return null;
    if (local !== null && !LOCAL.test(local)) return null;
    if (relay !== null && !RELAY.test(relay)) return null;
    if (local === null && relay === null) return null;
    return { publicKey, code, local, relay };
  } catch {
    return null;
  }
}

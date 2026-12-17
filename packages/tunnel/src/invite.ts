import { z } from 'zod';
import { fromBase64Url, toBase64Url } from './bytes.js';

/** Das Schema der Kopplungs-Links; die App öffnet sie. */
export const INVITE_SCHEME = 'jarvos:';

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

const Url = z.url({ protocol: /^(https?|wss?)$/ });

export function encodeInvite(invite: Invite): string {
  const params = new URLSearchParams({ k: toBase64Url(invite.publicKey), c: invite.code });
  if (invite.local) params.set('l', invite.local);
  if (invite.relay) params.set('r', invite.relay);
  return `${INVITE_SCHEME}//pair?${params.toString()}`;
}

/** Liest einen Kopplungs-Link; `null`, wenn er nicht passt. */
export function decodeInvite(link: string): Invite | null {
  try {
    const url = new URL(link);
    if (url.protocol !== INVITE_SCHEME || url.host !== 'pair') return null;
    const key = url.searchParams.get('k');
    const code = url.searchParams.get('c');
    const local = url.searchParams.get('l');
    const relay = url.searchParams.get('r');
    if (!key || !code) return null;
    const publicKey = fromBase64Url(key);
    if (publicKey.length !== 32) return null;
    if (local !== null && !Url.safeParse(local).success) return null;
    if (relay !== null && !Url.safeParse(relay).success) return null;
    if (local === null && relay === null) return null;
    return { publicKey, code, local, relay };
  } catch {
    return null;
  }
}

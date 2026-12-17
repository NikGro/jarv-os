import { deviceIdOf, pairThroughTunnel, toBase64Url, type Invite } from '@jarvos/tunnel';
import { reachable, tunnelTarget } from './connection';
import { endpointFor } from './routes';
import type { Pairing } from './storage';

export class PairingError extends Error {}

/**
 * Tauscht den Einmal-Code aus dem QR-Code gegen ein Sitzungs-Token: im Heimnetz direkt,
 * sonst durch den verschlüsselten Tunnel über den Projekt-Server.
 */
export async function pair(invite: Invite, name: string): Promise<Pairing> {
  const known = {
    publicKey: toBase64Url(invite.publicKey),
    deviceId: deviceIdOf(invite.publicKey),
    local: invite.local,
    relay: invite.relay,
  };
  if (invite.local && (await reachable(invite.local))) {
    const response = await fetch(endpointFor(invite.local, '/auth/pair'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: invite.code, name }),
    });
    const body = (await response.json()) as { token?: string; error?: string };
    if (!response.ok || !body.token) throw new PairingError(body.error ?? response.statusText);
    return { ...known, token: body.token };
  }
  if (invite.relay) {
    const token = await pairThroughTunnel(
      tunnelTarget({ ...known, relay: invite.relay }),
      invite.code,
      name,
    );
    return { ...known, token };
  }
  throw new PairingError('unreachable');
}

import { JarvClient } from '@jarvos/sdk';
import { fromBase64Url, TunnelSocket, type TunnelTarget } from '@jarvos/tunnel';
import { endpointFor, syncUrlFor } from './routes';
import type { Pairing } from './storage';

/** Wie die App das Gerät erreicht: direkt im Heimnetz oder über den Projekt-Server. */
export type Route = 'local' | 'relay';

/** Ob das Gerät unter seiner Adresse im Heimnetz antwortet. */
export async function reachable(local: string, timeoutMs = 1500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(endpointFor(local, '/health'), { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Zuhause direkt, sonst über den Projekt-Server. */
export async function chooseRoute(pairing: Pairing): Promise<Route | null> {
  if (pairing.local && (await reachable(pairing.local))) return 'local';
  if (pairing.relay) return 'relay';
  return pairing.local ? 'local' : null;
}

export function tunnelTarget(pairing: { relay: string; deviceId: string; publicKey: string }) {
  return {
    relay: pairing.relay,
    deviceId: pairing.deviceId,
    publicKey: fromBase64Url(pairing.publicKey),
  } satisfies TunnelTarget;
}

export function createClient(pairing: Pairing, route: Route): JarvClient {
  const { local, relay, token } = pairing;
  if (route === 'local' && local) {
    return new JarvClient(syncUrlFor(local), { token });
  }
  if (route === 'relay' && relay) {
    const target = tunnelTarget({ ...pairing, relay });
    return new JarvClient(relay, {
      connect: () => new TunnelSocket(target, { type: 'sync', token }),
    });
  }
  throw new Error('Keine Adresse für diesen Weg');
}

/** Wartet, bis der Client online ist (oder gibt nach `timeoutMs` auf). */
export function whenOnline(client: JarvClient, timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (client.state.status === 'online') {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      stop();
      reject(new Error('Keine Verbindung'));
    }, timeoutMs);
    const stop = client.subscribe((state) => {
      if (state.status === 'online' || state.status === 'unauthorized') {
        clearTimeout(timer);
        stop();
        if (state.status === 'online') resolve();
        else reject(new Error('Nicht angemeldet'));
      }
    });
  });
}

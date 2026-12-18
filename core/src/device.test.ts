import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEVICE_SCREEN_PATH, type DeviceScreen } from '@jarvos/schema';
import { Access } from './access.js';
import { isLocalRequest, SelfAddresses } from './device.js';
import { createCoreServer } from './server.js';
import { Store } from './store.js';

const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

async function start() {
  const store = new Store(':memory:');
  const access = new Access(join(mkdtempSync(join(tmpdir(), 'jarvos-geraet-')), 'geheim'));
  // Die eigene Adresse gibt es erst nach dem Start; geprüft wird erst beim Abruf.
  const publicUrls: string[] = [];
  const server = createCoreServer(store, access, {
    addresses: new SelfAddresses({ port: 0, publicUrls, interfaces: () => [] }),
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  // Eine Adresse, unter der niemand antwortet, fällt bei der Prüfung heraus.
  publicUrls.push('http://127.0.0.1:9', origin);
  closers.push(() => {
    server.close();
    store.close();
  });
  return { access, origin };
}

describe('Bildschirm am Gerät', () => {
  it('nennt nur Adressen, unter denen sich Jarv-OS selbst erreicht', async () => {
    const { origin } = await start();
    const screen = (await (await fetch(origin + DEVICE_SCREEN_PATH)).json()) as DeviceScreen;
    expect(screen).toEqual({ configured: false, addresses: [origin], invite: null });
  });

  it('zeigt nach der Einrichtung eine Einladung für ein Administratorkonto', async () => {
    const { access, origin } = await start();
    await access.setup('anna', 'lang genug', { kind: 'browser', name: 'Test' });
    const screen = (await (await fetch(origin + DEVICE_SCREEN_PATH)).json()) as DeviceScreen;
    expect(screen.invite?.role).toBe('admin');
  });

  it('lässt nur Anfragen vom Gerät selbst zu', () => {
    const request = (remoteAddress: string) =>
      ({ socket: { remoteAddress } }) as Parameters<typeof isLocalRequest>[0];
    expect(isLocalRequest(request('127.0.0.1'))).toBe(true);
    expect(isLocalRequest(request('::ffff:127.0.0.1'))).toBe(true);
    expect(isLocalRequest(request('::1'))).toBe(true);
    expect(isLocalRequest(request('192.168.1.20'))).toBe(false);
  });
});

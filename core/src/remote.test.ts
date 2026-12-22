import { once } from 'node:events';
import { existsSync, mkdtempSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { connect, createServer as createTcpServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelayServer } from '@jarvos/relay/server';
import { SESSION_COOKIE, SYNC_PATH, SYNC_PROTOCOL } from '@jarvos/schema';
import { JarvClient } from '@jarvos/sdk';
import {
  createDeviceKey,
  decodeStreamFrame,
  encodeStreamFrame,
  fromBase64Url,
  RELAY_CLIENT_PATH,
  startClientHandshake,
  STREAM_CHUNK,
  STREAM_WINDOW,
  StreamKind,
  tunnelKeyOf,
  type TunnelSession,
} from '@jarvos/tunnel';
import { afterEach, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { Access } from './access.js';
import { loadDeviceKey, RemoteLink } from './remote.js';
import { createCoreServer } from './server.js';
import { Store } from './store.js';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function listen(server: Server | HttpServer): Promise<string> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanups.push(() => server.close());
  return `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

const creditFor = (bytes: number) => {
  const payload = new Uint8Array(4);
  new DataView(payload.buffer).setUint32(0, bytes);
  return payload;
};

/**
 * Die App im Kleinen: ein Port auf dem eigenen Gerät, dessen Verbindungen durch den Tunnel
 * laufen. Gibt die Adresse des Ports zurück.
 */
async function startApp(url: string, deviceStatic: Uint8Array): Promise<string> {
  const tunnel = new WebSocket(url);
  cleanups.push(() => {
    tunnel.terminate();
  });
  const handshake = startClientHandshake(deviceStatic);
  tunnel.on('open', () => {
    tunnel.send(handshake.hello);
  });
  const [reply] = (await once(tunnel, 'message')) as [Buffer];
  const session: TunnelSession = handshake.finish(new Uint8Array(reply));
  const receivers = new Map<number, (kind: number, payload: Uint8Array) => void>();
  tunnel.on('message', (data: Buffer) => {
    const { stream, kind, payload } = decodeStreamFrame(session.open(new Uint8Array(data)));
    receivers.get(stream)?.(kind, payload);
  });
  let next = 1;
  return listen(
    createTcpServer((socket) => {
      const stream = next++;
      const send = (kind: number, payload: Uint8Array) => {
        tunnel.send(session.seal(encodeStreamFrame({ stream, kind, payload })));
      };
      // Wie die App: nie mehr unterwegs, als das Gerät erlaubt.
      let window = STREAM_WINDOW;
      let waiting = Buffer.alloc(0);
      const flush = () => {
        while (waiting.length > 0 && window > 0) {
          const chunk = waiting.subarray(0, Math.min(window, STREAM_CHUNK));
          waiting = waiting.subarray(chunk.length);
          window -= chunk.length;
          send(StreamKind.data, new Uint8Array(chunk));
        }
      };
      receivers.set(stream, (kind, payload) => {
        if (kind === StreamKind.end) socket.end();
        if (kind === StreamKind.credit) {
          window += Buffer.from(payload).readUInt32BE();
          flush();
        }
        if (kind !== StreamKind.data) return;
        socket.write(payload, () => {
          send(StreamKind.credit, creditFor(payload.length));
        });
      });
      socket.on('data', (data) => {
        waiting = Buffer.concat([waiting, data as Buffer]);
        flush();
      });
      socket.on('error', () => undefined);
      socket.on('close', () => {
        if (receivers.delete(stream)) send(StreamKind.end, new Uint8Array());
      });
    }),
  );
}

async function startCore(relayUrl?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-'));
  const store = new Store(':memory:');
  const access = new Access(join(dir, 'geheim'));
  await access.setup('anna', 'richtig-geheim', { kind: 'browser', name: 'Test' });
  const key = loadDeviceKey(join(dir, 'geheim', 'geraet-schluessel'));
  const remote = new RemoteLink({
    relayUrl,
    key,
    accept: (stream) => server.emit('connection', stream),
  });
  const server = createCoreServer(store, access, { remote });
  const address = await listen(server);
  remote.start();
  cleanups.push(() => {
    remote.close();
  });
  return { address, remote, key };
}

/** Meldet sich an wie die Oberfläche in der App und wartet auf den Sync. */
async function useWebGui(app: string): Promise<void> {
  const login = await fetch(`http://${app}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: `http://${app}` },
    body: JSON.stringify({ username: 'anna', password: 'richtig-geheim', kind: 'browser' }),
  });
  expect(login.status).toBe(200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
  expect(cookie).toContain(SESSION_COOKIE);
  const url = `ws://${app}${SYNC_PATH}`;
  const headers = { cookie, origin: `http://${app}` };
  const client = new JarvClient(url, {
    connect: () => new WebSocket(url, SYNC_PROTOCOL, { headers }),
  });
  cleanups.push(() => {
    client.close();
  });
  await vi.waitFor(() => {
    expect(client.state.status).toBe('online');
  });
}

it('trägt die Oberfläche im Heimnetz durch den Tunnel', async () => {
  const { address, remote } = await startCore();
  const link = new URL(remote.status(`http://${address}`).link ?? '');
  const key = fromBase64Url(link.searchParams.get('k') ?? '');
  await useWebGui(await startApp(`ws://${address}/tunnel`, key));
});

it('trägt die Oberfläche von unterwegs über den Projekt-Server', async () => {
  const relay = await listen(createRelayServer());
  const { remote } = await startCore(`http://${relay}`);
  await vi.waitFor(() => {
    expect(remote.status(null).state).toBe('online');
  });
  const link = new URL(remote.status(null).link ?? '');
  const id = link.searchParams.get('d') ?? '';
  const key = fromBase64Url(link.searchParams.get('k') ?? '');
  await useWebGui(await startApp(`ws://${relay}${RELAY_CLIENT_PATH}${id}`, key));
});

it('gibt Apps aus dem Tunnel nicht die Rechte des Geräts selbst', async () => {
  const { address, remote } = await startCore();
  const key = new URL(remote.status(`http://${address}`).link ?? '').searchParams.get('k') ?? '';
  const app = await startApp(`ws://${address}/tunnel`, fromBase64Url(key));
  expect((await fetch(`http://${app}/device`)).status).not.toBe(200);
});

it('trennt eine App mit falschem Geräteschlüssel', async () => {
  const { address } = await startCore();
  const wrong = tunnelKeyOf(createDeviceKey().publicKey);
  await expect(startApp(`ws://${address}/tunnel`, wrong)).rejects.toThrow();
});

it('hält große Antworten zurück, bis die App sie abnimmt', async () => {
  const size = 4 * STREAM_WINDOW;
  const big = createServer((_, response) => response.end(Buffer.alloc(size, 'x')));
  const key = createDeviceKey();
  const remote = new RemoteLink({
    relayUrl: undefined,
    key,
    accept: (stream) => big.emit('connection', stream),
  });
  const entry = createCoreServer(new Store(':memory:'), new Access(mkdtempSync(tmpdir() + '/j-')), {
    remote,
  });
  const app = await startApp(`ws://${await listen(entry)}/tunnel`, tunnelKeyOf(key.publicKey));
  expect(await (await fetch(`http://${app}/`)).text()).toHaveLength(size);
});

it('übersteht große Anfragen, die der Core ablehnt', async () => {
  const { address, remote } = await startCore();
  const key = new URL(remote.status(`http://${address}`).link ?? '').searchParams.get('k') ?? '';
  const app = await startApp(`ws://${address}/tunnel`, fromBase64Url(key));
  const socket = connect(Number(app.split(':')[1]), '127.0.0.1');
  cleanups.push(() => socket.destroy());
  let received = '';
  socket.on('data', (data) => {
    received += data.toString();
  });
  const size = 4 * STREAM_WINDOW;
  socket.write(
    'POST /auth/login HTTP/1.1\r\nHost: jarv\r\nContent-Type: application/json\r\n' +
      `Content-Length: ${String(size)}\r\n\r\n`,
  );
  socket.write(Buffer.alloc(size));
  // Dieselbe Verbindung trägt danach die nächste Anfrage.
  socket.write('GET /health HTTP/1.1\r\nHost: jarv\r\n\r\n');
  await vi.waitFor(() => {
    expect(received).toMatch(/^HTTP\/1\.1 400 .*HTTP\/1\.1 200 /s);
  });
});

it('behält den Geräteschlüssel über einen Neustart', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'geheim', 'schluessel');
  const key = loadDeviceKey(file);
  expect(existsSync(file)).toBe(true);
  expect(loadDeviceKey(file)).toEqual(key);
});

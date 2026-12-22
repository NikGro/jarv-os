import type { AddressInfo } from 'node:net';
import {
  createDeviceKey,
  decodeFrame,
  encodeFrame,
  fromBase64Url,
  RelayCloseCode,
  signChallenge,
  toBase64Url,
  type DeviceKey,
} from '@jarvos/tunnel';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createRelayServer, type RelayOptions } from './server.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

async function startRelay(options: RelayOptions = {}): Promise<string> {
  const server = createRelayServer({ helloTimeoutMs: 500, ...options });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => server.close());
  return `ws://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

function open(url: string): WebSocket {
  const socket = new WebSocket(url);
  cleanups.push(() => {
    socket.terminate();
  });
  return socket;
}

const closeCode = (socket: WebSocket) =>
  new Promise<number>((resolve) => socket.once('close', resolve));
const nextMessage = (socket: WebSocket) =>
  new Promise<{ data: Buffer; isBinary: boolean }>((resolve) =>
    socket.once('message', (data: Buffer, isBinary) => {
      resolve({ data, isBinary });
    }),
  );
const json = async (socket: WebSocket) =>
  JSON.parse((await nextMessage(socket)).data.toString()) as Record<string, unknown>;

/** Verbindet ein Gerät und weist es aus; `sign` kann eine falsche Unterschrift liefern. */
async function connectDevice(relay: string, key: DeviceKey, signWith: DeviceKey = key) {
  const socket = open(`${relay}/device`);
  const challenge = await json(socket);
  socket.send(
    JSON.stringify({
      type: 'hello',
      publicKey: toBase64Url(key.publicKey),
      signature: signChallenge(signWith, fromBase64Url(String(challenge.nonce))),
    }),
  );
  return socket;
}

describe('Projekt-Server', () => {
  it('reicht Bytes zwischen App und Gerät weiter', async () => {
    const relay = await startRelay();
    const device = await connectDevice(relay, createDeviceKey());
    const { deviceId } = await json(device);
    const app = open(`${relay}/connect/${String(deviceId)}`);
    const opened = await json(device);
    expect(opened).toMatchObject({ type: 'open' });
    const channel = Number(opened.channel);

    app.send(new Uint8Array([1, 2, 3]));
    const frame = await nextMessage(device);
    expect(frame.isBinary).toBe(true);
    expect(decodeFrame(new Uint8Array(frame.data))).toEqual({
      channel,
      payload: new Uint8Array([1, 2, 3]),
    });

    device.send(encodeFrame(channel, new Uint8Array([9])));
    expect(new Uint8Array((await nextMessage(app)).data)).toEqual(new Uint8Array([9]));

    const appClosed = closeCode(app);
    device.send(JSON.stringify({ type: 'close', channel }));
    expect(await appClosed).toBe(1000);
  });

  it('lässt nur Geräte mit passender Unterschrift herein', async () => {
    const relay = await startRelay();
    const impostor = await connectDevice(relay, createDeviceKey(), createDeviceKey());
    expect(await closeCode(impostor)).toBe(RelayCloseCode.unauthorized);
    const silent = open(`${relay}/device`);
    expect(await closeCode(silent)).toBe(RelayCloseCode.unauthorized);
  });

  it('trennt Apps, wenn das Gerät fehlt oder zu viele verbunden sind', async () => {
    const relay = await startRelay({ maxClientsPerDevice: 1 });
    expect(await closeCode(open(`${relay}/connect/unbekannt`))).toBe(RelayCloseCode.deviceOffline);

    const key = createDeviceKey();
    const device = await connectDevice(relay, key);
    const { deviceId } = await json(device);
    const first = open(`${relay}/connect/${String(deviceId)}`);
    await json(device);
    expect(await closeCode(open(`${relay}/connect/${String(deviceId)}`))).toBe(
      RelayCloseCode.tooMany,
    );

    // Meldet sich dasselbe Gerät neu, weicht die alte Verbindung samt ihren Apps.
    const firstClosed = closeCode(first);
    const replaced = closeCode(device);
    await connectDevice(relay, key);
    expect(await replaced).toBe(RelayCloseCode.replaced);
    expect(await firstClosed).toBe(RelayCloseCode.deviceOffline);
  });

  it('begrenzt Geräte und Verbindungen je Adresse', async () => {
    const relay = await startRelay({ maxDevices: 1, connectionsPerMinute: 3 });
    await json(await connectDevice(relay, createDeviceKey()));
    const second = await connectDevice(relay, createDeviceKey());
    expect(await closeCode(second)).toBe(RelayCloseCode.tooMany);

    await closeCode(open(`${relay}/connect/unbekannt`));
    const refused = open(`${relay}/connect/unbekannt`);
    const error = await new Promise<Error>((resolve) => refused.once('error', resolve));
    expect(error.message).toContain('429');
  });
});

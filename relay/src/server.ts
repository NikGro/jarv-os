import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  decodeFrame,
  DeviceToRelay,
  deviceIdOf,
  encodeFrame,
  fromBase64Url,
  RELAY_CLIENT_PATH,
  RELAY_DEVICE_PATH,
  RELAY_MAX_PAYLOAD,
  RelayCloseCode,
  toBase64Url,
  verifyChallenge,
  type RelayToDevice,
} from '@jarvos/tunnel';
import { WebSocketServer, WebSocket, type RawData } from 'ws';

export interface RelayOptions {
  /** So viele Apps dürfen gleichzeitig mit einem Gerät verbunden sein. */
  maxClientsPerDevice?: number;
  /** So lange hat ein Gerät Zeit, sich auszuweisen. */
  helloTimeoutMs?: number;
  /** Abstand der Pings, mit denen tote Verbindungen auffallen. */
  pingIntervalMs?: number;
}

interface DeviceLink {
  socket: WebSocket;
  clients: Map<number, WebSocket>;
  nextChannel: number;
}

/** Puffert eine Gegenstelle mehr als das, ist sie zu langsam und wird getrennt. */
const MAX_BUFFERED = 4 * RELAY_MAX_PAYLOAD;

function toBytes(data: RawData): Uint8Array {
  return Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data);
}

function send(socket: WebSocket, data: Uint8Array | string): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > MAX_BUFFERED) {
    socket.terminate();
    return;
  }
  socket.send(data);
}

function control(socket: WebSocket, message: RelayToDevice): void {
  send(socket, JSON.stringify(message));
}

function reject(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

/**
 * Der Projekt-Server: Geräte verbinden sich ausgehend und weisen sich mit ihrem Schlüssel
 * aus, Apps verbinden sich mit der Kennung eines Geräts. Er reicht nur verschlüsselte
 * Bytes weiter und speichert nichts.
 */
export function createRelayServer({
  maxClientsPerDevice = 8,
  helloTimeoutMs = 10_000,
  pingIntervalMs = 30_000,
}: RelayOptions = {}): Server {
  const devices = new Map<string, DeviceLink>();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: RELAY_MAX_PAYLOAD + 4 });
  const alive = new WeakSet<WebSocket>();

  const server = createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return;
    }
    response.writeHead(404).end();
  });

  function acceptDevice(socket: WebSocket): void {
    const nonce = randomBytes(32);
    let link: DeviceLink | undefined;
    let id = '';
    const timeout = setTimeout(() => {
      socket.close(RelayCloseCode.unauthorized);
    }, helloTimeoutMs);
    control(socket, { type: 'challenge', nonce: toBase64Url(nonce) });

    socket.on('message', (data, isBinary) => {
      if (!link) {
        const hello = isBinary ? undefined : parseControl(data);
        if (hello?.type !== 'hello') {
          socket.close(RelayCloseCode.unauthorized);
          return;
        }
        let publicKey: Uint8Array;
        try {
          publicKey = fromBase64Url(hello.publicKey);
        } catch {
          socket.close(RelayCloseCode.unauthorized);
          return;
        }
        if (publicKey.length !== 32 || !verifyChallenge(publicKey, nonce, hello.signature)) {
          socket.close(RelayCloseCode.unauthorized);
          return;
        }
        clearTimeout(timeout);
        id = deviceIdOf(publicKey);
        devices.get(id)?.socket.close(RelayCloseCode.replaced);
        link = { socket, clients: new Map(), nextChannel: 1 };
        devices.set(id, link);
        control(socket, { type: 'ready', deviceId: id });
        return;
      }
      if (isBinary) {
        const { channel, payload } = decodeFrame(toBytes(data));
        const client = link.clients.get(channel);
        if (client) send(client, payload);
        return;
      }
      const message = parseControl(data);
      if (message?.type === 'close') link.clients.get(message.channel)?.close(1000);
    });

    socket.on('close', () => {
      clearTimeout(timeout);
      if (!link) return;
      for (const client of link.clients.values()) client.close(RelayCloseCode.deviceOffline);
      if (devices.get(id) === link) devices.delete(id);
    });
  }

  function acceptClient(socket: WebSocket, deviceId: string): void {
    const device = devices.get(deviceId);
    if (!device) {
      socket.close(RelayCloseCode.deviceOffline);
      return;
    }
    if (device.clients.size >= maxClientsPerDevice) {
      socket.close(RelayCloseCode.tooMany);
      return;
    }
    const channel = device.nextChannel;
    device.nextChannel = (device.nextChannel % 0xffff_ffff) + 1;
    device.clients.set(channel, socket);
    control(device.socket, { type: 'open', channel });

    socket.on('message', (data, isBinary) => {
      if (!isBinary) {
        socket.close(1003);
        return;
      }
      send(device.socket, encodeFrame(channel, toBytes(data)));
    });
    socket.on('close', () => {
      if (device.clients.get(channel) !== socket) return;
      device.clients.delete(channel);
      control(device.socket, { type: 'close', channel });
    });
  }

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(request.url ?? '/', 'http://relay').pathname;
    const deviceId = path.startsWith(RELAY_CLIENT_PATH)
      ? path.slice(RELAY_CLIENT_PATH.length)
      : null;
    if (path !== RELAY_DEVICE_PATH && !deviceId) {
      reject(socket, '404 Not Found');
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('error', () => {
        ws.terminate();
      });
      if (deviceId) acceptClient(ws, deviceId);
      else acceptDevice(ws);
    });
  });

  const ping = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, pingIntervalMs);
  ping.unref();
  server.on('close', () => {
    clearInterval(ping);
    for (const ws of sockets.clients) ws.terminate();
  });

  return server;
}

function parseControl(data: RawData): DeviceToRelay | undefined {
  try {
    const result = DeviceToRelay.safeParse(JSON.parse(Buffer.from(toBytes(data)).toString()));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

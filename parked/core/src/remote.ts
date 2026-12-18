import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  SYNC_PROTOCOL,
  TOKEN_PROTOCOL_PREFIX,
  type RemoteState,
  type RemoteStatus,
} from '@jarvos/schema';
import {
  acceptHandshake,
  createDeviceKey,
  decodeFrame,
  deviceIdOf,
  deviceKeyFromSecret,
  encodeFrame,
  fromBase64Url,
  RELAY_DEVICE_PATH,
  RelayToDevice,
  signChallenge,
  toBase64Url,
  TunnelRequest,
  type DeviceKey,
  type DeviceToRelay,
  type TunnelReply,
  type TunnelSession,
} from '@jarvos/tunnel';
import { WebSocket, type RawData } from 'ws';
import { AccessError, type Access } from './access.js';
import { Emitter } from './emitter.js';

/** Liest den Schlüssel dieses Geräts oder legt ihn beim ersten Start an. */
export function loadDeviceKey(file: string): DeviceKey {
  try {
    return deviceKeyFromSecret(fromBase64Url(readFileSync(file, 'utf8').trim()));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const key = createDeviceKey();
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, toBase64Url(key.secretKey), { mode: 0o600 });
  return key;
}

interface Channel {
  session?: TunnelSession;
  started: boolean;
  local?: WebSocket;
  /** Nachrichten der App, bis die Verbindung zum eigenen Sync steht. */
  queue: string[];
}

/** So viele Nachrichten einer App werden gepuffert, solange der Sync noch aufgeht. */
const QUEUE_LIMIT = 100;
const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 60_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytes(data: RawData): Uint8Array {
  return Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data);
}

export interface RemoteOptions {
  /** Basisadresse des Projekt-Servers, z. B. `wss://relay.example.org`. */
  relayUrl: string | undefined;
  key: DeviceKey;
  access: Access;
  /** Der eigene Sync, z. B. `ws://127.0.0.1:8040/sync`; steht erst fest, wenn der Core lauscht. */
  syncUrl: () => string;
}

/**
 * Hält die ausgehende Verbindung zum Projekt-Server. Für jede App, die sich darüber
 * meldet, beantwortet es den Handschlag des Tunnels und verbindet sie dann mit dem
 * eigenen Sync, als säße sie im Heimnetz. Der Projekt-Server sieht davon nichts.
 */
export class RemoteLink {
  readonly changes = new Emitter();
  readonly deviceId: string;
  readonly publicKey: Uint8Array;
  #state: RemoteState;
  #socket: WebSocket | undefined;
  #retries = 0;
  #timer: NodeJS.Timeout | undefined;
  #stopped = false;
  readonly #channels = new Map<number, Channel>();

  constructor(private readonly options: RemoteOptions) {
    this.publicKey = options.key.publicKey;
    this.deviceId = deviceIdOf(options.key.publicKey);
    this.#state = options.relayUrl ? 'connecting' : 'off';
  }

  status(): RemoteStatus {
    return { state: this.#state, relay: this.options.relayUrl ?? null, deviceId: this.deviceId };
  }

  start(): void {
    if (this.options.relayUrl) this.#connect();
  }

  close(): void {
    this.#stopped = true;
    clearTimeout(this.#timer);
    this.#socket?.close();
  }

  #setState(state: RemoteState): void {
    if (state === this.#state) return;
    this.#state = state;
    this.changes.emit();
  }

  #connect(): void {
    const url = `${String(this.options.relayUrl).replace(/\/+$/, '')}${RELAY_DEVICE_PATH}`;
    this.#setState('connecting');
    const socket = new WebSocket(url);
    this.#socket = socket;
    socket.on('message', (data, isBinary) => {
      if (isBinary) this.#onFrame(bytes(data));
      else this.#onControl(decoder.decode(bytes(data)));
    });
    socket.on('error', () => {
      // `close` folgt und plant den nächsten Versuch.
    });
    socket.on('close', () => {
      for (const channel of this.#channels.keys()) this.#drop(channel, false);
      if (this.#stopped) return;
      this.#setState('offline');
      const delay = Math.min(MAX_RETRY_MS, MIN_RETRY_MS * 2 ** this.#retries++);
      this.#timer = setTimeout(
        () => {
          this.#connect();
        },
        delay * (0.75 + Math.random() / 2),
      );
    });
  }

  #control(message: DeviceToRelay): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(message));
  }

  #onControl(text: string): void {
    let message: RelayToDevice;
    try {
      message = RelayToDevice.parse(JSON.parse(text));
    } catch {
      return;
    }
    switch (message.type) {
      case 'challenge':
        this.#control({
          type: 'hello',
          publicKey: toBase64Url(this.options.key.publicKey),
          signature: signChallenge(this.options.key, fromBase64Url(message.nonce)),
        });
        return;
      case 'ready':
        this.#retries = 0;
        this.#setState('online');
        return;
      case 'open':
        this.#channels.set(message.channel, { started: false, queue: [] });
        return;
      case 'close':
        this.#drop(message.channel, false);
    }
  }

  #onFrame(frame: Uint8Array): void {
    const { channel: id, payload } = decodeFrame(frame);
    const channel = this.#channels.get(id);
    if (!channel) return;
    if (!channel.session) {
      try {
        const { reply, session } = acceptHandshake(this.options.key, payload);
        channel.session = session;
        this.#socket?.send(encodeFrame(id, reply));
      } catch {
        this.#drop(id, true);
      }
      return;
    }
    let text: string;
    try {
      text = decoder.decode(channel.session.open(payload));
    } catch {
      this.#drop(id, true);
      return;
    }
    if (channel.started) {
      if (channel.local?.readyState === WebSocket.OPEN) channel.local.send(text);
      else if (channel.queue.length < QUEUE_LIMIT) channel.queue.push(text);
      else this.#drop(id, true);
      return;
    }
    channel.started = true;
    this.#start(id, channel, text);
  }

  #start(id: number, channel: Channel, text: string): void {
    let request: TunnelRequest;
    try {
      request = TunnelRequest.parse(JSON.parse(text));
    } catch {
      this.#drop(id, true);
      return;
    }
    if (request.type === 'pair') {
      try {
        const token = this.options.access.pair(request.code, request.name, 'remote');
        this.#reply(id, { type: 'tunnel.paired', token });
      } catch (error) {
        const message = error instanceof AccessError ? error.message : 'Interner Fehler';
        this.#reply(id, { type: 'tunnel.error', message });
      }
      this.#drop(id, true);
      return;
    }
    const local = new WebSocket(this.options.syncUrl(), [
      SYNC_PROTOCOL,
      `${TOKEN_PROTOCOL_PREFIX}${request.token}`,
    ]);
    channel.local = local;
    local.on('open', () => {
      for (const queued of channel.queue.splice(0)) local.send(queued);
    });
    local.on('message', (data) => {
      this.#send(id, decoder.decode(bytes(data)));
    });
    local.on('error', () => {
      // `close` folgt.
    });
    local.on('close', (code) => {
      if (!this.#channels.has(id)) return;
      this.#reply(id, { type: 'tunnel.closed', code });
      this.#drop(id, true);
    });
  }

  #send(id: number, text: string): void {
    const session = this.#channels.get(id)?.session;
    if (!session || this.#socket?.readyState !== WebSocket.OPEN) return;
    this.#socket.send(encodeFrame(id, session.seal(encoder.encode(text))));
  }

  #reply(id: number, reply: TunnelReply): void {
    this.#send(id, JSON.stringify(reply));
  }

  /** Beendet einen Kanal; `notify` sagt dem Projekt-Server, dass er die App trennen soll. */
  #drop(id: number, notify: boolean): void {
    const channel = this.#channels.get(id);
    if (!channel) return;
    this.#channels.delete(id);
    channel.local?.close();
    if (notify) this.#control({ type: 'close', channel: id });
  }
}

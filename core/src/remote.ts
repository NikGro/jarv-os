import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Duplex } from 'node:stream';
import type { RemoteState, RemoteStatus } from '@jarvos/schema';
import {
  createDeviceKey,
  decodeFrame,
  deviceIdOf,
  deviceKeyFromSecret,
  encodeFrame,
  encodeInvite,
  fromBase64Url,
  RELAY_DEVICE_PATH,
  RelayToDevice,
  signChallenge,
  toBase64Url,
  type DeviceKey,
  type DeviceToRelay,
} from '@jarvos/tunnel';
import { WebSocket, type RawData } from 'ws';
import { Emitter } from './emitter.js';
import { Tunnel } from './tunnel.js';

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

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 60_000;
/** Der Projekt-Server pingt alle 30 Sekunden; bleibt das aus, ist die Verbindung tot. */
const SILENCE_MS = 75_000;

function bytes(data: RawData): Uint8Array {
  return Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data);
}

export interface RemoteOptions {
  /** Adresse des Projekt-Servers, z. B. `https://relay.example.org`. */
  relayUrl: string | undefined;
  key: DeviceKey;
  /** Übergibt eine Verbindung aus dem Tunnel dem Webserver. */
  accept: (stream: Duplex) => void;
}

/**
 * Verbindet Apps mit dem Webserver des Cores, Ende-zu-Ende-verschlüsselt: von unterwegs über
 * eine ausgehende Verbindung zum Projekt-Server, im Heimnetz direkt. Der Projekt-Server sieht
 * nur verschlüsselte Bytes. Anmelden muss sich eine App wie jeder Browser.
 */
export class RemoteLink {
  readonly changes = new Emitter();
  #state: RemoteState;
  #socket: WebSocket | undefined;
  #retries = 0;
  #timer: NodeJS.Timeout | undefined;
  #silence: NodeJS.Timeout | undefined;
  #stopped = false;
  readonly #tunnels = new Map<number, Tunnel>();

  constructor(private readonly options: RemoteOptions) {
    this.#state = options.relayUrl ? 'connecting' : 'off';
  }

  /** Der Zustand und der Kopplungs-Link; `local` ist die Adresse, unter der die Oberfläche offen ist. */
  status(local: string | null): RemoteStatus {
    const { relayUrl, key } = this.options;
    const relay = relayUrl ?? null;
    return {
      state: this.#state,
      link: local || relay ? encodeInvite({ publicKey: key.publicKey, local, relay }) : null,
    };
  }

  start(): void {
    if (this.options.relayUrl) this.#connect(this.options.relayUrl);
  }

  close(): void {
    this.#stopped = true;
    clearTimeout(this.#timer);
    this.#socket?.terminate();
  }

  /** Nimmt eine App an, die im Heimnetz direkt verbunden ist. */
  acceptLocal(socket: WebSocket): void {
    const tunnel = this.#tunnel(
      (message) => {
        socket.send(message);
      },
      () => {
        socket.close();
      },
    );
    socket.on('message', (data) => {
      tunnel.receive(bytes(data));
    });
    socket.on('error', () => {
      // `close` folgt.
    });
    socket.on('close', () => {
      tunnel.destroy();
    });
  }

  #tunnel(send: (message: Uint8Array) => void, close: () => void): Tunnel {
    const { key, accept } = this.options;
    return new Tunnel({ key, accept, send, close });
  }

  #setState(state: RemoteState): void {
    if (state === this.#state) return;
    this.#state = state;
    this.changes.emit();
  }

  #connect(relayUrl: string): void {
    this.#setState('connecting');
    const socket = new WebSocket(new URL(RELAY_DEVICE_PATH, relayUrl.replace(/^http/, 'ws')));
    this.#socket = socket;
    const alive = () => {
      clearTimeout(this.#silence);
      this.#silence = setTimeout(() => {
        socket.terminate();
      }, SILENCE_MS);
    };
    alive();
    socket.on('ping', alive);
    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        const { channel, payload } = decodeFrame(bytes(data));
        this.#tunnels.get(channel)?.receive(payload);
      } else this.#onControl(Buffer.from(bytes(data)).toString());
    });
    socket.on('error', () => {
      // `close` folgt und plant den nächsten Versuch.
    });
    socket.on('close', () => {
      clearTimeout(this.#silence);
      for (const channel of [...this.#tunnels.keys()]) this.#drop(channel);
      if (this.#stopped) return;
      this.#setState('offline');
      const delay = Math.min(MAX_RETRY_MS, MIN_RETRY_MS * 2 ** this.#retries++);
      this.#timer = setTimeout(
        () => {
          this.#connect(relayUrl);
        },
        delay * (0.75 + Math.random() / 2),
      );
    });
  }

  #send(message: Uint8Array | string): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(message);
  }

  #control(message: DeviceToRelay): void {
    this.#send(JSON.stringify(message));
  }

  #onControl(text: string): void {
    let message: RelayToDevice;
    try {
      message = RelayToDevice.parse(JSON.parse(text));
    } catch {
      return;
    }
    const { key } = this.options;
    switch (message.type) {
      case 'challenge':
        this.#control({
          type: 'hello',
          publicKey: toBase64Url(key.publicKey),
          signature: signChallenge(key, fromBase64Url(message.nonce)),
        });
        return;
      case 'ready':
        this.#retries = 0;
        this.#setState('online');
        console.log(`Projekt-Server verbunden, Gerät ${deviceIdOf(key.publicKey)}`);
        return;
      case 'open': {
        const { channel } = message;
        this.#tunnels.set(
          channel,
          this.#tunnel(
            (payload) => {
              this.#send(encodeFrame(channel, payload));
            },
            () => {
              this.#drop(channel);
              this.#control({ type: 'close', channel });
            },
          ),
        );
        return;
      }
      case 'close':
        this.#drop(message.channel);
    }
  }

  #drop(channel: number): void {
    const tunnel = this.#tunnels.get(channel);
    this.#tunnels.delete(channel);
    tunnel?.destroy();
  }
}

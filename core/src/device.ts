import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { DEVICE_SCREEN_PATH, type DeviceScreen } from '@jarvos/schema';
import type { Access } from './access.js';

/** So lange gilt eine geprüfte Liste, bevor der Core die Adressen erneut ausprobiert. */
const CACHE_MS = 60 * 1000;
const PROBE_TIMEOUT_MS = 2000;

export interface SelfAddressOptions {
  port: number;
  /** Ausdrücklich eingestellte Adressen; sie stehen vorn. */
  publicUrls: string[];
  fetch?: typeof fetch;
  /** IPv4-Adressen der Netzwerkkarten; ohne liest sie der Core selbst aus. */
  interfaces?: () => string[];
  now?: () => number;
}

function interfaceAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((infos) => infos ?? [])
    .filter((info) => info.family === 'IPv4' && !info.internal)
    .map((info) => info.address);
}

/**
 * Die Adressen, unter denen sich Jarv-OS selbst erreicht. Jede Kandidatin wird über
 * `/health` angefragt; sie zählt nur, wenn die Antwort die Kennung dieses Laufs trägt.
 */
export class SelfAddresses {
  /** Zufällige Kennung dieses Laufs; `/health` nennt sie. */
  readonly instance = randomBytes(12).toString('base64url');
  #cache: { addresses: Promise<string[]>; at: number } | null = null;

  constructor(private readonly options: SelfAddressOptions) {}

  list(): Promise<string[]> {
    const now = (this.options.now ?? Date.now)();
    if (!this.#cache || now - this.#cache.at > CACHE_MS) {
      this.#cache = { addresses: this.#probeAll(), at: now };
    }
    return this.#cache.addresses;
  }

  async #probeAll(): Promise<string[]> {
    const { port, publicUrls, interfaces = interfaceAddresses } = this.options;
    const candidates = [
      ...new Set([...publicUrls, ...interfaces().map((ip) => `http://${ip}:${String(port)}`)]),
    ];
    const reachable = await Promise.all(candidates.map((url) => this.#reaches(url)));
    return candidates.filter((_, index) => reachable[index]);
  }

  async #reaches(url: string): Promise<boolean> {
    try {
      const response = await (this.options.fetch ?? fetch)(`${url}/health`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      const body = (await response.json()) as { instance?: unknown };
      return body.instance === this.instance;
    } catch {
      return false;
    }
  }
}

/** Ob eine Anfrage vom Gerät selbst kommt. */
export function isLocalRequest(request: IncomingMessage): boolean {
  const address = request.socket.remoteAddress ?? '';
  return address === '::1' || /^(::ffff:)?127\./.test(address);
}

/**
 * Beantwortet `/device` für den Bildschirm am Gerät: geprüfte Adressen und eine Einladung für
 * ein Administratorkonto. Wer den Bildschirm sieht, steht vor dem Gerät; darum antwortet der
 * Core nur auf Anfragen, die vom Gerät selbst kommen.
 */
export function handleDevice(
  access: Access,
  addresses: SelfAddresses,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  if (request.url !== DEVICE_SCREEN_PATH || request.method !== 'GET') return false;
  if (!isLocalRequest(request)) {
    response.writeHead(403).end();
    return true;
  }
  void addresses.list().then((list) => {
    const screen: DeviceScreen = {
      configured: access.configured,
      addresses: list,
      invite: access.configured ? access.deviceInvite() : null,
    };
    response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(JSON.stringify(screen));
  });
  return true;
}

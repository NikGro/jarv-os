import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { JarvClient, type SyncSocket } from './client.js';

/** Eine Verbindung, die nur tut, was der Test ihr sagt. */
class FakeSocket implements SyncSocket {
  readyState = 0;
  #onClose: ((event: { code: number }) => void) | undefined;
  send(): void {
    throw new Error('Wird hier nicht gebraucht');
  }
  close(): void {
    this.readyState = 3;
    this.#onClose?.({ code: 1006 });
  }
  addEventListener(type: 'message' | 'close', listener: (event: never) => void): void {
    if (type === 'close') this.#onClose = listener as (event: { code: number }) => void;
  }
}

let sockets: FakeSocket[] = [];
let client: JarvClient;
beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  client = new JarvClient('', {
    connect: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
  });
});
afterEach(() => {
  client.close();
  vi.useRealTimers();
});

it('bricht einen Aufbau ab, der nicht vorankommt, und versucht es neu', () => {
  vi.advanceTimersByTime(10_000);
  expect(sockets[0]?.readyState).toBe(3);
  vi.advanceTimersByTime(500);
  expect(sockets).toHaveLength(2);
});

it('lässt eine offene Verbindung in Ruhe', () => {
  if (sockets[0]) sockets[0].readyState = 1;
  vi.advanceTimersByTime(60_000);
  client.wake();
  expect(sockets).toHaveLength(1);
});

it('versucht es sofort und nur einmal, wenn jemand wieder hinsieht', () => {
  for (let i = 0; i < 6; i++) {
    sockets.at(-1)?.close();
    vi.runOnlyPendingTimers();
  }
  sockets.at(-1)?.close();
  const before = sockets.length;
  client.wake();
  client.wake();
  expect(sockets).toHaveLength(before + 1);
  vi.advanceTimersByTime(9_000);
  expect(sockets).toHaveLength(before + 1);
});

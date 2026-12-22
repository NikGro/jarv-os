import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelayServer } from '@jarvos/relay/server';
import type { MoveChange, MoveStatus } from '@jarvos/schema';
import { describe, expect, it, vi } from 'vitest';
import { Moves, type MoveFile, type MoveHandlers } from './moves.js';

const post = (url: string, path: string, key: string, body: unknown = {}) =>
  fetch(`${url}/${path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Ein Projektserver und ein Import, der sich wie nach einem Neustart neu öffnen lässt. */
async function setup(handlers: Partial<MoveHandlers> = {}) {
  const server = createRelayServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + String((server.address() as AddressInfo).port);
  const dir = mkdtempSync(join(tmpdir(), 'jarv-move-'));
  const readAll: MoveHandlers['sort'] = ({ files, positions }) => {
    for (const { name, text } of files) positions[name] = text?.length ?? 0;
    return Promise.resolve('');
  };
  const start = () =>
    new Moves(join(dir, 'move.db'), origin, {
      sort: readAll,
      keep: () => Promise.resolve(),
      apply: () => Promise.resolve(null),
      ...handlers,
    });
  const test = {
    moves: start(),
    restart: () => {
      test.moves.close();
      test.moves = start();
    },
    state: (state: MoveStatus['state']) =>
      vi.waitFor(() => {
        expect(test.moves.status().state).toBe(state);
      }),
    /** Öffnet den Zugang und meldet den bisherigen Assistenten an. */
    login: async () => {
      test.moves.open();
      await vi.waitFor(() => {
        expect(test.moves.status().url).toBeTruthy();
      });
      const { url = '', password = '' } = test.moves.status();
      const { token } = (await (await post(url, 'login', password)).json()) as { token: string };
      return { url, password, token };
    },
    [Symbol.dispose]: () => {
      test.moves.close();
      server.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  return test;
}

describe('Übergabe', () => {
  it('nimmt Dateien unverändert an, übersteht einen Neustart und schließt mit /finish', async () => {
    const seen: MoveFile[][] = [];
    using test = await setup({
      sort: ({ files, positions }) => {
        seen.push([...files]);
        for (const { name, text } of files) positions[name] = text?.length ?? 0;
        return Promise.resolve('');
      },
    });
    const { url, password, token } = await test.login();
    expect((await post(url, 'login', password)).status).toBe(401);
    expect(test.moves.status().password).toBeUndefined();
    expect((await post(url, 'finish', token)).status).toBe(409);
    expect((await post(url, 'upload', token, { name: '../secret', text: 'x' })).status).toBe(400);
    const memory = { name: 'info.md', text: 'Kakao' };
    expect((await post(url, 'upload', token, memory)).status).toBe(201);
    expect((await post(url, 'upload', token, memory)).status).toBe(200);
    expect((await post(url, 'upload', token, { ...memory, text: 'Tee' })).status).toBe(409);
    test.restart();
    await vi.waitFor(() => {
      expect(test.moves.status().online).toBe(true);
    });
    const base64 = Buffer.from([0, 255, 1]).toString('base64');
    expect((await post(url, 'upload', token, { name: 'skills/tee/a.bin', base64 })).status).toBe(
      201,
    );
    expect(test.moves.status().files).toEqual(['info.md', 'skills/tee/a.bin']);
    expect((await post(url, 'finish', token)).status).toBe(202);
    await test.state('review');
    expect(seen).toEqual([
      [
        { name: 'info.md', size: 5, text: 'Kakao' },
        { name: 'skills/tee/a.bin', size: 3, text: null },
      ],
    ]);
    await vi.waitFor(async () => {
      expect((await post(url, 'upload', token, memory)).status).toBe(404);
    });
  });

  it('erzeugt ohne Server keine Zugangsdaten', () => {
    const none = () => Promise.resolve(null);
    const moves = new Moves(':memory:', '', { sort: none, keep: async () => {}, apply: none });
    expect(moves.open()).toEqual({ state: 'unavailable', files: [], bytes: 0, online: false });
    moves.close();
  });
});

describe('Einsortieren', () => {
  it('arbeitet in Durchgängen, verwirft einen gescheiterten und macht dort weiter', async () => {
    let round = 0;
    using test = await setup({
      sort: ({ positions, changes }) => {
        round += 1;
        const at = positions['a.md'] ?? 0;
        changes.push({ kind: 'note', path: `${String(at)}.md`, content: 'x' });
        positions['a.md'] = at + 50;
        return Promise.resolve(round === 2 ? null : `Stand ${String(at)}`);
      },
    });
    const { url, token } = await test.login();
    await post(url, 'upload', token, { name: 'a.md', text: 'a'.repeat(100) });
    test.moves.finish();
    await test.state('failed');
    test.restart();
    test.moves.finish();
    await test.state('review');
    const { review, open, left } = test.moves.status();
    expect(review?.changes.map((c) => 'path' in c && c.path)).toEqual(['0.md', '50.md']);
    expect({ open, left }).toEqual({ open: 'Stand 50', left: [] });
  });

  it('geht zur Prüfung und nennt den Rest, wenn der Helfer nicht weiterkommt', async () => {
    using test = await setup({ sort: () => Promise.resolve('') });
    const { url, token } = await test.login();
    await post(url, 'upload', token, { name: 'a.md', text: 'Text' });
    test.moves.finish();
    await test.state('review');
    expect(test.moves.status()).toMatchObject({ left: ['a.md'], review: { changes: [] } });
  });

  it('bricht auf Wunsch auch mitten im Einsortieren ab', async () => {
    let signal: AbortSignal | undefined;
    using test = await setup({
      sort: (round) => {
        signal = round.signal;
        return new Promise(() => undefined);
      },
    });
    const { url, token } = await test.login();
    await post(url, 'upload', token, { name: 'a.md', text: 'Text' });
    test.moves.finish();
    await test.state('sorting');
    expect(test.moves.cancel()).toMatchObject({ state: 'idle', files: [] });
    expect(signal?.aborted).toBe(true);
  });
});

describe('Prüfung', () => {
  const note = (path: string): MoveChange => ({ kind: 'note', path, content: 'x' });
  const sort: MoveHandlers['sort'] = ({ positions, changes }) => {
    positions['a.md'] = 4;
    changes.push(note('1.md'), note('2.md'), note('3.md'));
    return Promise.resolve('');
  };
  async function reviewed(handlers: Partial<MoveHandlers>) {
    const test = await setup({ sort, ...handlers });
    const { url, token } = await test.login();
    await post(url, 'upload', token, { name: 'a.md', text: 'Text' });
    test.moves.finish();
    await test.state('review');
    test.restart();
    return test;
  }

  it('übernimmt nur das Ausgewählte, legt die Originale ab und räumt auf', async () => {
    const applied: MoveChange[] = [];
    const kept: string[] = [];
    using test = await reviewed({
      keep: (files) => {
        kept.push(...files.keys());
        return Promise.resolve();
      },
      apply: (change) => {
        applied.push(change);
        return Promise.resolve(null);
      },
    });
    const id = test.moves.status().review?.id ?? '';
    expect(await test.moves.review(id, [0, 2])).toMatchObject({
      state: 'done',
      applied: 2,
      files: [],
    });
    expect(applied).toEqual([note('1.md'), note('3.md')]);
    expect(kept).toEqual(['a.md']);
    await expect(test.moves.review(id, [0])).rejects.toThrow();
  });

  it('lässt stehen, was sich geändert hat oder scheitert', async () => {
    let fail = true;
    using test = await reviewed({
      apply: (change) => {
        if (!('path' in change)) return Promise.resolve(null);
        if (change.path === '1.md' && change.content === 'x')
          return Promise.resolve({ ...change, content: 'neu' });
        if (change.path === '3.md' && fail) return Promise.reject(new Error('Kein Arbeitsplatz'));
        return Promise.resolve(null);
      },
    });
    await expect(
      test.moves.review(test.moves.status().review?.id ?? '', [0, 1, 2]),
    ).rejects.toThrow('Kein Arbeitsplatz');
    fail = false;
    const { review } = test.moves.status();
    expect(review).toMatchObject({
      changed: true,
      changes: [{ path: '1.md', content: 'neu' }, { path: '3.md' }],
    });
    expect(await test.moves.review(review?.id ?? '', [0, 1])).toMatchObject({
      state: 'done',
      applied: 3,
    });
  });
});

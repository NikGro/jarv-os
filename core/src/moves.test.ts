import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelayServer } from '@jarvos/relay/server';
import { expect, it, vi } from 'vitest';
import { Moves } from './moves.js';

it.each(['agent', 'manual', 'accept', 'reject', 'multi'])(
  'übergibt Text und Skill über den Projektserver, Abschluss durch %s',
  async (mode) => {
    const server = createRelayServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + String((server.address() as AddressInfo).port);
    const dir = mkdtempSync(join(tmpdir(), 'jarv-move-'));
    const sorted: string[] = [];
    const applied: string[] = [];
    const setup = () =>
      new Moves(
        join(dir, 'move.db'),
        origin,
        (text, _chats, changes) => {
          if (mode === 'accept' || mode === 'reject')
            changes.push({ kind: 'character', previous: '', content: 'Neu' });
          sorted.push(text);
          if (mode === 'multi' && sorted.length === 2) return Promise.resolve(false);
          return Promise.resolve(true);
        },
        ({ kind }) => {
          applied.push(kind);
        },
      );
    let moves = setup();
    try {
      moves.open();
      await vi.waitFor(() => {
        expect(moves.status().url).toBeTruthy();
      });
      const { url, password } = moves.status();
      const post = (path: string, key: string, body: unknown = {}) =>
        fetch(String(url) + '/' + path, {
          method: 'POST',
          headers: { authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      expect((await post('login', 'x'.repeat(43))).status).toBe(401);
      const login = await post('login', String(password));
      expect(login.status).toBe(200);
      const { token } = (await login.json()) as { token: string };
      expect((await post('login', String(password))).status).toBe(401);
      expect(moves.status().password).toBeUndefined();
      expect((await post('finish', token)).status).toBe(409);
      expect((await post('upload', token, { name: '../secret', text: 'x' })).status).toBe(400);
      const memory = { name: 'info.md', text: 'Kakao' };
      expect((await post('upload', token, memory)).status).toBe(201);
      expect((await post('upload', token, memory)).status).toBe(200);
      expect((await post('upload', token, { ...memory, text: 'Tee' })).status).toBe(409);
      moves.close();
      moves = setup();
      await vi.waitFor(() => {
        expect(moves.status().online).toBe(true);
      });
      expect(
        (
          await post('upload', token, {
            name: 'skills/tee/SKILL.md',
            base64: Buffer.from('Earl Grey').toString('base64'),
          })
        ).status,
      ).toBe(201);
      expect(moves.status().files).toEqual(['info.md', 'skills/tee/SKILL.md']);
      if (mode === 'multi') {
        expect(
          (await post('upload', token, { name: 'large.md', text: 'a'.repeat(65000) })).status,
        ).toBe(201);
      }
      if (mode === 'agent') expect((await post('finish', token)).status).toBe(202);
      else moves.finish();
      if (mode === 'accept' || mode === 'reject') {
        await vi.waitFor(() => {
          expect(moves.status().state).toBe('review');
        });
        const id = String(moves.status().preview?.id);
        moves.close();
        moves = setup();
        expect(applied).toEqual([]);
        moves.review(id, mode === 'accept');
        expect(() => moves.review(id, true)).toThrow();
        expect(applied).toEqual(mode === 'accept' ? ['character'] : []);
      }
      if (mode === 'multi') {
        await vi.waitFor(() => {
          expect(moves.status()).toMatchObject({
            state: 'failed',
            progress: { total: 2, completed: 1, applied: 0 },
          });
        });
        moves.close();
        moves = setup();
        moves.finish();
      }
      await vi.waitFor(() => {
        expect(moves.status().state).toBe('done');
      });
      moves.finish();
      expect(sorted).toHaveLength(mode === 'multi' ? 3 : 1);
      if (mode === 'multi') {
        expect(sorted[2]).toBe(sorted[1]);
        expect(moves.status().progress).toMatchObject({ completed: 2, applied: 0 });
      }
      expect(sorted[0]).toContain('Kakao');
      expect(sorted[0]).toContain('Earl Grey');
      await vi.waitFor(async () => {
        expect((await post('upload', token, memory)).status).toBe(404);
      });
    } finally {
      moves.close();
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
it('erzeugt ohne Server keine Zugangsdaten', () => {
  const m = new Moves(':memory:', '', () => Promise.resolve(true));
  expect(m.open()).toEqual({ state: 'unavailable', files: [], bytes: 0, online: false });
  m.close();
});

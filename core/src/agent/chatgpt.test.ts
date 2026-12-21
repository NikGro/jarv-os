import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect, vi } from 'vitest';
import { ClaudeAccount } from '../account.js';
import { Store } from '../store.js';
import { Approvals } from '../approvals.js';
import { Providers } from './api-provider.js';
import type { AgentOutput } from './provider.js';

const test = vi.hoisted(() => ({
  auth: 'synthetic-private-material',
  complete: vi.fn<(ok: boolean) => void>(),
}));
vi.mock('./codex.js', () => ({
  Codex: class {
    constructor(
      private auth: string,
      private save: (s: string) => void,
    ) {}
    close() {}
    startLogin(callback: (ok: boolean) => void) {
      test.complete.mockImplementation((ok: boolean) => {
        this.save(test.auth);
        callback(ok);
      });
      return Promise.resolve({ url: 'https://auth.openai.com/codex/device', code: 'TEST' });
    }
    async *run(
      _system: string,
      _prompt: string,
      _tools: unknown[],
      execute: (
        name: string,
        args: unknown,
        emit: (event: AgentOutput) => void,
      ) => Promise<{ ok: boolean }>,
    ) {
      expect(this.auth).toBe(test.auth);
      const emit = vi.fn();
      expect((await execute('unknown', {}, emit)).ok).toBe(false);
      expect((await execute('read_file', {}, emit)).ok).toBe(true);
      yield { type: 'text', delta: 'OK' };
      yield { type: 'done', sessionId: 'api:chatgpt' };
    }
  },
}));
it('schaltet erst nach ChatGPT-Bestätigung um und trennt die Modellsitzungen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chatgpt-test-'));
  const store = new Store(':memory:');
  const account = new ClaudeAccount(dir, () => Promise.reject(new Error()), {});
  const approvals = new Approvals({ store, timeZone: () => 'UTC' });
  const create = () =>
    new Providers({
      dir,
      store,
      account,
      approvals,
      claude: {
        run: () => {
          throw new Error();
        },
      },
    });
  const api = create();
  const chat = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { title: 'Test', sessionId: 'previous' } },
    'user',
  ).id;
  try {
    const challenge = await api.logins.start({ provider: 'chatgpt' });
    expect(await api.finish(challenge.id, false)).toBe(false);
    test.complete(true);
    expect(api.api).toBe(false);
    expect(await api.finish(challenge.id, false)).toBe(true);
    await expect(api.finish(challenge.id, false)).rejects.toThrow();
    expect(store.byKind('conversation')[0]?.data.sessionId).toBeNull();
    const next = create();
    expect(next.status()).toMatchObject({ login: 'chatgpt' });
    expect(readFileSync(join(dir, 'api-provider.json'), 'utf8')).not.toContain(test.auth);
    const markExternal = vi.fn();
    const events = [];
    for await (const event of next.run({
      prompt: 'test',
      systemPrompt: 'test',
      sessionId: null,
      tools: [{ name: 'read_file', description: 'demo', input: {}, run: () => 'data' }],
      context: {
        signal: new AbortController().signal,
        person: 'a',
        conversationId: chat,
        attach: vi.fn(),
        gesture: vi.fn(),
        offerChoices: vi.fn(),
        markExternal,
      },
    }))
      events.push(event);
    expect(events.at(-1)).toEqual({ type: 'done', sessionId: 'api:chatgpt' });
    expect(markExternal).toHaveBeenCalledOnce();
    await next.configure(null);
    expect(create().api).toBe(false);
  } finally {
    api.close();
    store.close();
    rmSync(dir, { recursive: true });
  }
});

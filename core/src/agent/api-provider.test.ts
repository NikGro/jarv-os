import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, vi } from 'vitest';
import { Providers } from './api-provider.js';
import { ClaudeAccount } from '../account.js';
import { Store } from '../store.js';
import { Approvals } from '../approvals.js';
import { ensureSettings } from '../settings.js';
import { Knowledge } from '../knowledge.js';

it.each(['openai', 'gemini'] as const)(
  'prüft, verschlüsselt und trennt %s ohne externen Aufruf',
  async (provider) => {
    const dir = mkdtempSync(join(tmpdir(), 'api-test-'));
    const store = new Store(':memory:');
    const account = new ClaudeAccount(dir, () => Promise.reject(new Error()), {});
    const approvals = new Approvals({ store, timeZone: () => 'UTC' });
    const claude = {
      run: () => {
        throw new Error('No fallback');
      },
    };
    const fresh = () => new Providers({ dir, store, approvals, claude, account });
    const key = 'test-only-placeholder';
    const mock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'a' }, { id: 'b' }] }))
      .mockResolvedValueOnce(
        Response.json({ choices: [{ message: { content: 'Test' }, finish_reason: 'stop' }] }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', mock);
    try {
      await fresh().configure({ provider, key, model: 'a', fast: 'b' });
      expect(readFileSync(join(dir, 'api-provider.json'), 'utf8')).not.toContain(key);
      const api = fresh();
      const run = async () => {
        const outputs = [];
        for await (const event of api.run({
          context: {
            person: 'test',
            signal: new AbortController().signal,
            conversationId: 'abc',
            attach: vi.fn(),
            gesture: vi.fn(),
            offerChoices: vi.fn(),
          },
          systemPrompt: 'test',
          prompt: 'hi',
          sessionId: null,
          model: 'fast',
          tools: [],
        }))
          outputs.push(event);
        return outputs;
      };
      expect(await run()).toEqual([
        { type: 'text', delta: 'Test' },
        { type: 'done', sessionId: 'api:' + provider },
      ]);
      expect(mock.mock.calls[1]?.[1]?.body).toContain('"model":"b"');
      expect(await run()).toMatchObject([{ type: 'error', reason: 'limited' }]);
      expect(api.status().limit).not.toBeNull();
      await api.configure(null);
      expect(fresh().api).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      store.close();
      rmSync(dir, { recursive: true });
    }
  },
);

it('übernimmt alte Freigaben einmal und beachtet den Widerruf in den Entscheidungen', async () => {
  const store = new Store(':memory:');
  const dir = mkdtempSync(join(tmpdir(), 'approval-test-'));
  const knowledge = new Knowledge(dir);
  const owner = 'anna';
  try {
    ensureSettings(store);
    const settings = store.byKind('settings')[0];
    if (!settings) throw new Error();
    store.dispatch(
      {
        type: 'object.update',
        id: settings.id,
        changes: { approvals: { mode: 'ask', grants: [{ risk: 'delete', until: null }] } },
      },
      'system',
    );
    const approvals = new Approvals({
      store,
      timeZone: () => 'UTC',
      decisions: () => ({ owner, knowledge }),
    });
    approvals.migrate();
    approvals.migrate();
    const decision = knowledge.decisions(owner)[0];
    if (!decision) throw new Error();
    expect(decision.grant).toBe('delete');
    expect(store.byKind('settings')[0]?.data.approvals.grants).toEqual([]);
    const conversationId = store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { owner, title: 'Test' } },
      'user',
    ).id;
    const check = () =>
      approvals.check({
        conversationId,
        command: 'rm -r a',
        attach: (id) => {
          approvals.decide(id, 'deny');
        },
      });
    expect((await check()).ok).toBe(true);
    knowledge.deleteDecision(owner, decision.id);
    expect((await check()).ok).toBe(false);
  } finally {
    store.close();
    rmSync(dir, { recursive: true });
  }
});

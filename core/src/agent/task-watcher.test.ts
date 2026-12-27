import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Store } from '../store.js';
import { Jobs } from '../jobs.js';
import { TaskWatcher } from './task-watcher.js';
import type { AgentProvider } from './provider.js';
function setup(result: string, reserve = true, actual?: string, requires?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'tasks-'));
  const store = new Store(':memory:');
  const jobs = new Jobs({ store, open: null });
  const chat = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { title: 'Test' } },
    'user',
  ).id;
  const id = store.dispatch(
    { type: 'object.create', kind: 'task', data: { title: 'Test', notes: 'Ziel' } },
    'user',
  ).id;
  const notify = vi.fn();
  const provider: AgentProvider = {
    async *run(input) {
      await Promise.resolve();
      if (input.model === 'worker' && actual !== undefined) {
        await input.tools[0]?.run({ path: 'test', content: 'expected' }, input.context);
      }
      if (input.model === 'fast') {
        expect(input.tools).toHaveLength(0);
        expect(input.sessionId).toBeNull();
      }
      yield {
        type: 'text',
        delta:
          input.model === 'fast' ? JSON.stringify({ result, requires, summary: 'Stand' }) : 'Beleg',
      };
      yield { type: 'done', sessionId: 'unused' };
    },
  };
  const create = () =>
    new TaskWatcher({
      store,
      dir,
      jobs,
      notify,
      provider,
      tools: [{ name: 'write_file', input: {}, description: 'test', run: () => 'Saved test' }],
      readFile: () => Promise.resolve(actual),
      chat: () => chat,
      busy: () => false,
      reserve: () => Promise.resolve(reserve),
      rules: () => '',
    });
  return {
    create,
    notify,
    task: () => store.byKind('task')[0]?.data,
    edit: (notes: string) =>
      store.dispatch({ type: 'object.update', id, changes: { notes } }, 'user'),
    resume: () =>
      store.dispatch({ type: 'object.update', id, changes: { status: 'open' } }, 'user'),
    close: () => {
      jobs.close();
      store.close();
      rmSync(dir, { recursive: true });
    },
  };
}
it.each([
  ['stalled', 3],
  ['progress', 25],
  ['blocked', 3],
  ['done', 1],
] as const)('prüft %s auch nach Neustart', async (result, n) => {
  const s = setup(result);
  try {
    for (let i = 0; i < n; i++) {
      expect(s.task()?.status).toBe('open');
      await s.create().tick();
    }
    expect(s.task()?.status).toBe(result === 'done' ? 'closed' : 'paused');
    expect(s.task()?.notes).toContain('Stand');
    await s.create().tick();
    expect(s.notify).toHaveBeenCalledOnce();
    if (n > 1) {
      s.resume();
      await s.create().tick();
      expect(s.task()?.status).toBe('open');
    }
  } finally {
    s.close();
  }
});
it.each(['input', 'permission'])(
  'wartet bei fehlender Voraussetzung %s sofort',
  async (requires) => {
    const s = setup('blocked', true, undefined, requires);
    try {
      await s.create().tick();
      expect(s.task()?.status).toBe('paused');
    } finally {
      s.close();
    }
  },
);
it('reserviert den Chat und meldet die Pause einmal', async () => {
  const s = setup('done', false);
  try {
    await s.create().tick();
    await s.create().tick();
    expect(s.task()?.status).toBe('paused');
    expect(s.notify).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

it('behält nach Neustart Ergänzungen hinter dem Fortschritt und ersetzt nur eigene Einträge', async () => {
  const s = setup('progress');
  try {
    await s.create().tick();
    const edited = (s.task()?.notes ?? '') + '\nMein Nachtrag';
    s.edit(edited);
    await s.create().tick();
    await s.create().tick();
    expect(s.task()?.notes).toBe(edited + '\n\n[Jarv-OS · Stand]\nStand');
  } finally {
    s.close();
  }
});

it.each([
  ['expected', 'closed'],
  ['changed', 'paused'],
])('prüft Schreibvorgänge nach dem Schritt erneut (%s)', async (actual, status) => {
  const s = setup('done', true, actual);
  try {
    await s.create().tick();
    expect(s.task()?.status).toBe(status);
    expect(s.notify).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

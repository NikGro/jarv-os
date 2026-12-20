import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Jobs } from '../jobs.js';
import { ensureSettings, findSettings } from '../settings.js';
import { Store } from '../store.js';
import { SyncWatcher, type SyncWatcherOptions } from './sync-watcher.js';
import {
  defineTool,
  type AgentOutput,
  type AgentProvider,
  type AgentRunInput,
  type RunContext,
} from './provider.js';

/** Ein Anbieter, der für jeden Aufruf mit `crontab` eine Abweichung notiert. */
class GuideProvider implements AgentProvider {
  readonly runs: AgentRunInput[] = [];
  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    this.runs.push(input);
    if (input.prompt.includes('crontab')) {
      await input.tools[0]?.run({ note: 'crontab instead of create_schedule.' }, input.context);
    }
    yield { type: 'done', sessionId: 'einmalig' };
  }
}

const command = defineTool({
  name: 'run_command',
  description: 'Runs a command.',
  input: { command: z.string() },
  run: () => 'ok',
});
const task = defineTool({
  name: 'create_task',
  description: 'Creates a task.',
  input: { title: z.string() },
  run: () => 'ok',
});

function setup(dir?: string, inventory?: SyncWatcherOptions['inventory']) {
  const store = new Store(':memory:');
  ensureSettings(store);
  const provider = new GuideProvider();
  let now = new Date('2026-12-18T08:00:00Z');
  const restart = () =>
    new SyncWatcher({
      ...(dir ? { dir } : {}),
      ...(inventory ? { inventory } : {}),
      store,
      provider,
      jobs: new Jobs({ store, open: null }),
      intervalMinutes: () => 60,
      rules: (owner) => (owner === 'anna' ? 'Keine Hinweise zu crontab.' : ''),
      now: () => now,
    });
  const watcher = restart();
  /** Lässt die Uhr um so viele Minuten weiterlaufen. */
  const later = (minutes: number) => {
    now = new Date(now.getTime() + minutes * 60_000);
  };
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const context: RunContext = {
    person: 'anna',
    conversationId,
    signal: new AbortController().signal,
    attach: () => undefined,
    offerChoices: () => undefined,
    gesture: () => undefined,
  };
  const [run, create] = watcher.watch([command, task]);
  const jobs = () => Object.values(store.objects).filter((o) => o.kind === 'job');
  return { store, watcher, provider, conversationId, context, run, create, jobs, later, restart };
}

describe('SyncWatcher', () => {
  it('prüft die Befehle erst, wenn sein Abstand um ist, und gibt Hinweise weiter', async () => {
    const { watcher, provider, conversationId, context, run, jobs, later } = setup();
    await run?.run(
      { command: 'crontab -l | { cat; echo "0 8 * * * report"; } | crontab -' },
      context,
    );
    later(59);
    await watcher.tick();
    expect(provider.runs).toHaveLength(0);

    later(1);
    await watcher.tick();

    expect(provider.runs[0]).toMatchObject({ model: 'fast', standalone: true });
    expect(provider.runs[0]?.prompt).toContain(
      '## Rules of the person\nKeine Hinweise zu crontab.',
    );
    expect(watcher.takeNotes(conversationId)).toEqual(['crontab instead of create_schedule.']);
    expect(watcher.takeNotes(conversationId)).toEqual([]);
    expect(jobs()[0]?.data).toMatchObject({
      type: 'watcher',
      watcher: 'sync',
      state: 'done',
      output: 'crontab instead of create_schedule.',
    });
  });

  it('bleibt still, wenn der Agent nichts im Arbeitsplatz getan hat', async () => {
    const { store, watcher, provider, context, create, jobs, later } = setup();
    await create?.run({ title: 'Einkaufen' }, context);
    later(60);
    await watcher.tick();
    expect(provider.runs).toHaveLength(0);
    expect(jobs()).toHaveLength(0);
    expect(findSettings(store)?.data.syncCheckedAt).toBe('2026-12-18T09:00:00.000Z');
  });

  it('prüft nur geänderte Einträge und prüft nach neuen Fähigkeiten erneut', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarv-stock-'));
    let capability = 'one';
    let fingerprint = 'original';
    let conversationId = '';
    const fixture = setup(dir, () =>
      Promise.resolve({
        conversationId,
        capability,
        entries: [
          { key: 'a', fingerprint, summary: 'Skill A' },
          { key: 'b', fingerprint: 'fixed', summary: 'Skill B' },
        ],
      }),
    );
    conversationId = fixture.conversationId;
    const { watcher, provider, later, restart } = fixture;
    let active = watcher;
    try {
      later(60);
      await active.tick();
      expect(provider.runs).toHaveLength(1);
      expect(provider.runs[0]?.prompt).toContain('Skill B');
      active.close();
      active = restart();
      later(60);
      await active.tick();
      expect(provider.runs).toHaveLength(1);
      fingerprint = 'changed';
      later(60);
      await active.tick();
      expect(provider.runs[1]?.prompt).toContain('Skill A');
      expect(provider.runs[1]?.prompt).not.toContain('Skill B');
      capability = 'two';
      later(60);
      await active.tick();
      expect(provider.runs[2]?.prompt).toContain('Skill B');
    } finally {
      active.close();
      fixture.store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stellt offene Prüfungen und Hinweise nach einem Neustart wieder her', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarv-sync-'));
    const { watcher, provider, context, run, later, restart } = setup(dir);
    try {
      await run?.run({ command: 'crontab -l' }, context);
      watcher.close();
      const resumed = restart();
      later(60);
      await resumed.tick();
      expect(provider.runs).toHaveLength(1);
      resumed.close();
      const verified = restart();
      expect(verified.takeNotes(context.conversationId)).toEqual([
        'crontab instead of create_schedule.',
      ]);
      later(60);
      await verified.tick();
      expect(provider.runs).toHaveLength(1);
      verified.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

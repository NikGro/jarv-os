import type { JarvObject, WatchStart } from '@jarvos/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from './store.js';
import {
  BATCH_MS,
  COOLDOWN_MS,
  MAX_LINES,
  RETRY_MS,
  Watchers,
  type WatchHandlers,
} from './watchers.js';

interface FakeRun {
  start: WatchStart;
  on: WatchHandlers;
  stopped: boolean;
}

let store: Store;
let watchers: Watchers;
let runs: FakeRun[];
let woken: { id: string; lines: string[]; skipped: number }[];

beforeEach(() => {
  vi.useFakeTimers();
  store = new Store(':memory:');
  runs = [];
  woken = [];
});
afterEach(() => {
  watchers.stop();
  store.close();
  vi.useRealTimers();
});

function begin(withWorkspace = true) {
  watchers = new Watchers({
    store,
    open: withWorkspace
      ? (start, on) => {
          const run: FakeRun = { start, on, stopped: false };
          runs.push(run);
          return () => {
            run.stopped = true;
          };
        }
      : null,
    wake: (id, lines, skipped) => {
      woken.push({ id, lines, skipped });
    },
  });
  watchers.start();
}

function create(data: Record<string, unknown> = {}): string {
  return store.dispatch(
    {
      type: 'object.create',
      kind: 'watcher',
      data: {
        title: 'Abgestürzte Container',
        instruction: 'Sag Bescheid.',
        command: 'docker events',
        pattern: 'die|oom',
        ...data,
      },
    },
    'user',
  ).id;
}

const watcher = (id: string) => store.get(id) as JarvObject<'watcher'>;
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('Beobachter', () => {
  it('startet eingeschaltete Beobachter und meldet, dass sie laufen', async () => {
    const id = create({ ignoreCase: true });
    create({ enabled: false });
    begin();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.start).toEqual({
      command: 'docker events',
      pattern: 'die|oom',
      ignoreCase: true,
    });
    await settle();
    expect(watcher(id).data).toMatchObject({ state: 'running', error: null });
  });

  it('sammelt Treffer kurz und weckt höchstens einmal pro Minute', async () => {
    const id = create();
    begin();
    const run = runs[0] as FakeRun;
    run.on.line('web die');
    run.on.line('db die');
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(woken).toEqual([{ id, lines: ['web die', 'db die'], skipped: 0 }]);

    run.on.line('cache die');
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(woken).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS);
    expect(woken).toHaveLength(2);
    expect(woken[1]?.lines).toEqual(['cache die']);
  });

  it('zählt Zeilen über die Höchstzahl nur', async () => {
    create();
    begin();
    for (let i = 0; i < MAX_LINES + 3; i += 1) runs[0]?.on.line(`zeile ${String(i)}`);
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(woken[0]?.lines).toHaveLength(MAX_LINES);
    expect(woken[0]?.skipped).toBe(3);
  });

  it('startet einen beendeten Befehl mit wachsendem Abstand neu und zeigt den Grund', async () => {
    const id = create();
    begin();
    runs[0]?.on.exit(1, 'docker: command not found');
    await settle();
    expect(watcher(id).data).toMatchObject({ state: 'failed', error: 'docker: command not found' });

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(runs).toHaveLength(2);
    expect(watcher(id).data.state).toBe('running');
    runs[1]?.on.exit(2, '');
    await settle();
    expect(watcher(id).data.error).toBe('Der Befehl endete mit Code 2.');
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(runs).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(runs).toHaveLength(3);
  });

  it('startet sofort neu, wenn Befehl oder Filter sich ändern', async () => {
    const id = create();
    begin();
    runs[0]?.on.exit(1, 'kaputt');
    await settle();
    store.dispatch(
      { type: 'object.update', id, changes: { command: 'docker events -f x' } },
      'user',
    );
    await settle();
    expect(runs).toHaveLength(2);
    expect(runs[1]?.start.command).toBe('docker events -f x');

    store.dispatch({ type: 'object.update', id, changes: { pattern: 'kill' } }, 'user');
    await settle();
    expect(runs[1]?.stopped).toBe(true);
    expect(runs[2]?.start.pattern).toBe('kill');
  });

  it('beendet ausgeschaltete und gelöschte Beobachter', async () => {
    const a = create();
    const b = create();
    begin();
    store.dispatch({ type: 'object.update', id: a, changes: { enabled: false } }, 'user');
    store.dispatch({ type: 'object.delete', id: b }, 'user');
    await settle();
    expect(runs.map((r) => r.stopped)).toEqual([true, true]);
    runs[0]?.on.line('spät die');
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(woken).toEqual([]);
  });

  it('meldet ohne Arbeitsplatz, dass nichts laufen kann', async () => {
    const id = create();
    begin(false);
    await settle();
    expect(watcher(id).data).toMatchObject({
      state: 'failed',
      error: 'Kein Arbeitsplatz eingerichtet.',
    });
  });
});

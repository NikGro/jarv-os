import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject, WatchStart } from '@jarvos/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from './store.js';
import {
  BATCH_MS,
  COOLDOWN_MS,
  MAX_FAILURES,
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

function begin(
  withWorkspace = true,
  failed = vi.fn<(watcher: JarvObject<'watcher'>) => void>(),
  dir?: string,
) {
  watchers = new Watchers({
    store,
    failed,
    ...(dir ? { dir } : {}),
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
        command: 'docker events',
        run: "jarvos-prompt 'Sag Bescheid.'",
        ...data,
      },
    },
    'user',
  ).id;
}

const watcher = (id: string) => store.get(id) as JarvObject<'watcher'>;
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('Skript-Auslöser', () => {
  it('startet eingeschaltete Skript-Auslöser und meldet, dass sie laufen', async () => {
    const id = create();
    create({ enabled: false });
    begin();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.start).toEqual({ command: 'docker events' });
    await settle();
    expect(watcher(id).data).toMatchObject({ state: 'running', error: null });
  });

  it('sammelt neue Zeilen kurz und startet den Ablauf höchstens einmal pro Minute', async () => {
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

  it('bündelt Zeilen aus abgestürzten und neu gestarteten Befehlen weiter', async () => {
    const id = create();
    begin();
    runs[0]?.on.line('Erste Meldung');
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    runs[0]?.on.line('Vor dem Abbruch');
    runs[0]?.on.exit(1, 'Fehler');
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    runs[1]?.on.line('Nach dem Neustart');
    expect(woken).toEqual([{ id, lines: ['Erste Meldung'], skipped: 0 }]);
    await vi.advanceTimersByTimeAsync(COOLDOWN_MS - RETRY_MS);
    expect(woken[1]).toEqual({
      id,
      lines: ['Vor dem Abbruch', 'Nach dem Neustart'],
      skipped: 0,
    });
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

  it('startet sofort neu, wenn der Befehl sich ändert, nicht beim Ablauf', async () => {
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

    store.dispatch({ type: 'object.update', id, changes: { run: "jarvos-prompt 'Neu'" } }, 'user');
    await settle();
    expect(runs).toHaveLength(2);
    expect(runs[1]?.stopped).toBe(false);
  });

  it('deaktiviert nach mehreren Abbrüchen und meldet das einmal', async () => {
    const id = create();
    const failed = vi.fn<(watcher: JarvObject<'watcher'>) => void>();
    begin(true, failed);
    for (let i = 0; i < MAX_FAILURES; i++) {
      runs.at(-1)?.on.exit(1, 'kaputt');
      await settle();
      if (i < MAX_FAILURES - 1) await vi.advanceTimersByTimeAsync(RETRY_MS * 2 ** i);
    }
    expect(runs).toHaveLength(MAX_FAILURES);
    expect(failed).toHaveBeenCalledOnce();
    expect(failed.mock.calls[0]?.[0].id).toBe(id);
    expect(watcher(id).data).toMatchObject({ enabled: false, state: 'failed' });
    expect(watcher(id).data.error).toContain('deaktiviert');

    watchers.stop();
    begin(true, failed);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(runs).toHaveLength(MAX_FAILURES);
    expect(failed).toHaveBeenCalledOnce();
    store.dispatch({ type: 'object.update', id, changes: { enabled: true } }, 'user');
    await settle();
    expect(runs).toHaveLength(MAX_FAILURES + 1);
    expect(watcher(id).data.state).toBe('running');
  });

  it('beendet ausgeschaltete und gelöschte Skript-Auslöser', async () => {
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
it('überspringt nur die wiederholten Startzeilen nach einem Neustart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'replay-'));
  try {
    create();
    begin(true, undefined, dir);
    runs[0]?.on.line('A');
    runs[0]?.on.line('B');
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    watchers.stop();
    begin(true, undefined, dir);
    for (const line of ['A', 'B', 'C', 'A']) runs[1]?.on.line(line);
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(woken.map((w) => w.lines)).toEqual([
      ['A', 'B'],
      ['C', 'A'],
    ]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

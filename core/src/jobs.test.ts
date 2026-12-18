import type { JarvObject, WatchStart } from '@jarvos/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Journal } from './journal.js';
import { Jobs, KEEP_ENDED_MS, OUTPUT_INTERVAL_MS, TAIL_LINES } from './jobs.js';
import { Store } from './store.js';
import type { WatchHandlers } from './watchers.js';

interface FakeRun {
  start: WatchStart;
  on: WatchHandlers;
  stopped: boolean;
}

let store: Store;
let jobs: Jobs;
let runs: FakeRun[];
let conversationId: string;

const open = (start: WatchStart, on: WatchHandlers) => {
  const run: FakeRun = { start, on, stopped: false };
  runs.push(run);
  return () => {
    run.stopped = true;
  };
};

const job = (id: string) => store.get(id) as JarvObject<'job'>;
const events = () =>
  Object.values(store.objects)
    .filter((o): o is JarvObject<'message'> => o.kind === 'message')
    .filter((m) => m.data.role === 'event');

beforeEach(() => {
  vi.useFakeTimers();
  store = new Store(':memory:');
  conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { title: 'Bau' } },
    'system',
  ).id;
  runs = [];
  jobs = new Jobs({ store, open });
});
afterEach(() => {
  jobs.close();
  store.close();
  vi.useRealTimers();
});

describe('Hintergrundprozesse', () => {
  it('laufen ohne Filter, zeigen ihre letzten Zeilen und wecken den Agenten am Ende', () => {
    const { id } = jobs.startProcess(conversationId, 'Build', 'make all');
    expect(runs[0]?.start).toEqual({
      command: 'make all',
      pattern: '',
      ignoreCase: false,
      env: {},
    });
    expect(job(id).data).toMatchObject({ type: 'process', state: 'running', detail: 'make all' });

    for (let i = 0; i < TAIL_LINES + 5; i += 1) runs[0]?.on.line(`Zeile ${String(i)}`);
    expect(job(id).data.output).toBe('');
    vi.advanceTimersByTime(OUTPUT_INTERVAL_MS);
    expect(job(id).data.output.split('\n')).toHaveLength(TAIL_LINES);
    expect(job(id).data.output).toMatch(/^Zeile 5\n/);

    runs[0]?.on.exit(0, '');
    expect(job(id).data.state).toBe('done');
    expect(job(id).data.endedAt).not.toBeNull();
    const [event] = events();
    expect(event?.data.conversationId).toBe(conversationId);
    expect(event?.data.text).toContain('Exit code 0.');
    expect(event?.data.event).toMatchObject({ source: 'process', title: 'Build', sourceId: id });
    expect(event?.data.event?.payload).toContain(`Zeile ${String(TAIL_LINES + 4)}`);
  });

  it('bekommen Passwörter als Umgebungsvariablen und zeigen statt des Werts den Namen', () => {
    const { id } = jobs.startProcess(conversationId, 'Sync', 'rsync', {
      NAS_PASSWORD: 'geheim-123',
    });
    expect(runs[0]?.start.env).toEqual({ NAS_PASSWORD: 'geheim-123' });
    runs[0]?.on.line('Anmeldung mit geheim-123');
    runs[0]?.on.exit(1, '');
    expect(job(id).data.output).toBe('Anmeldung mit [NAS_PASSWORD]');
    expect(events()[0]?.data.event?.payload).not.toContain('geheim-123');
  });

  it('melden einen Fehler mit dem Grund, wenn nichts ausgegeben wurde', () => {
    const { id } = jobs.startProcess(conversationId, 'Kaputt', 'false');
    runs[0]?.on.exit(null, 'Der Arbeitsplatz antwortet nicht.');
    expect(job(id).data).toMatchObject({
      state: 'failed',
      output: 'Der Arbeitsplatz antwortet nicht.',
    });
    expect(events()).toHaveLength(1);
  });

  it('lassen sich stoppen und wecken dann niemanden', () => {
    const { id } = jobs.startProcess(conversationId, 'Server', 'npm start');
    jobs.stop(id);
    expect(runs[0]?.stopped).toBe(true);
    expect(job(id).data.state).toBe('stopped');
    runs[0]?.on.exit(143, '');
    expect(job(id).data.state).toBe('stopped');
    expect(events()).toHaveLength(0);
  });

  it('enden mit ihrem Gespräch', () => {
    const { id } = jobs.startProcess(conversationId, 'Server', 'npm start');
    store.dispatch({ type: 'object.delete', id: conversationId }, 'system');
    expect(store.get(id)).toBeUndefined();
    expect(runs[0]?.stopped).toBe(true);
  });

  it('brauchen einen Arbeitsplatz', () => {
    const without = new Jobs({ store, open: null });
    expect(() => without.startProcess(conversationId, 'x', 'ls')).toThrow(/Arbeitsplatz/);
    without.close();
  });
});

describe('Subagenten', () => {
  it('zeigen, woran sie sind, und ihr Ergebnis', () => {
    jobs.agentStarted(conversationId, 'task-1', 'Preise vergleichen', 'Vergleiche …');
    const [id] = Object.keys(store.objects).filter((key) => store.get(key)?.kind === 'job');
    if (!id) throw new Error('Kein Job');
    expect(job(id).data).toMatchObject({
      type: 'agent',
      title: 'Preise vergleichen',
      detail: 'Vergleiche …',
      state: 'running',
    });
    jobs.agentProgress('task-1', 'search_journal');
    expect(job(id).data.output).toBe('search_journal');
    jobs.agentEnded('task-1', 'done', 'Laden B ist günstiger.');
    expect(job(id).data).toMatchObject({ state: 'done', output: 'Laden B ist günstiger.' });
  });

  it('enden mit ihrem Lauf', () => {
    jobs.agentStarted(conversationId, 'task-1', 'A', '');
    jobs.agentStarted(conversationId, 'task-2', 'B', '');
    jobs.agentEnded('task-1', 'done', 'fertig');
    jobs.runEnded(['task-1', 'task-2']);
    const states = Object.values(store.objects)
      .filter((o): o is JarvObject<'job'> => o.kind === 'job')
      .map((o) => [o.data.title, o.data.state]);
    expect(states).toEqual([
      ['A', 'done'],
      ['B', 'stopped'],
    ]);
  });

  it('lassen sich nicht einzeln stoppen', () => {
    jobs.agentStarted(conversationId, 'task-1', 'A', '');
    const [id] = Object.keys(store.objects).filter((key) => store.get(key)?.kind === 'job');
    expect(() => {
      jobs.stop(id ?? '');
    }).toThrow(/Lauf/);
  });
});

describe('Neustart', () => {
  it('stoppt, was noch lief, und räumt alte Jobs weg', () => {
    jobs.agentStarted(conversationId, 'task-1', 'Läuft', '');
    jobs.agentStarted(conversationId, 'task-2', 'Alt', '');
    jobs.agentEnded('task-2', 'done', '');
    vi.advanceTimersByTime(KEEP_ENDED_MS + 1);
    const restarted = new Jobs({ store, open });
    const left = Object.values(store.objects).filter(
      (o): o is JarvObject<'job'> => o.kind === 'job',
    );
    expect(left.map((o) => [o.data.title, o.data.state])).toEqual([['Läuft', 'stopped']]);
    restarted.close();
  });
});

describe('Journal', () => {
  it('hält fest, was beendete Jobs getan haben; stille Wächter-Durchgänge nicht', () => {
    const journal = new Journal(':memory:');
    const noted = new Jobs({ store, open, journal });
    const { id } = noted.startProcess(conversationId, 'Build', 'make all');
    runs.at(-1)?.on.exit(2, '');
    noted.watcherEnded(noted.watcherStarted(conversationId, 'sync', 'ls'), 'done', 'Alles gut.', {
      quiet: true,
    });
    noted.watcherEnded(noted.watcherStarted(conversationId, 'sync', 'crontab'), 'failed', '', {
      quiet: true,
    });
    expect(job(id).data.state).toBe('failed');
    expect(journal.recent(5)).toMatchObject([
      {
        kind: 'process',
        state: 'failed',
        channel: 'web',
        conversationId,
        subject: 'Build',
        summary: 'Exit code 2.',
      },
      { kind: 'sync', state: 'failed', subject: '' },
    ]);
    noted.close();
  });
});

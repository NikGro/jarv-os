import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject, Proactivity } from '@jarvos/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Jobs } from '../jobs.js';
import { Store } from '../store.js';
import { EventWatcher, type EventWatcherOptions } from './event-watcher.js';
import { discoverEvents } from './event-discovery.js';
import { defineTool } from './provider.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';

/** Ein Anbieter, der Mails mit „Rechnung“ für wichtig hält. */
class FilterProvider implements AgentProvider {
  readonly runs: AgentRunInput[] = [];
  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    this.runs.push(input);
    const reporter = input.tools.find(({ name }) => name === 'select_upcoming_event');
    if (reporter) {
      const reader = input.tools.find(({ name }) => name === 'list_calendar_events');
      const output = await reader?.run({}, input.context);
      if (output) {
        const [record] = JSON.parse(output) as { key: string; seen: boolean }[];
        if (record && !record.seen) await reporter.run({ key: record.key }, input.context);
      }
    } else if (input.prompt.includes('Rechnung')) {
      await input.tools[0]?.run({ note: 'An invoice is due.' }, input.context);
    }
    yield { type: 'done', sessionId: 'einmalig' };
  }
}

afterEach(() => {
  vi.useRealTimers();
});

function setup(
  proactivity: Proactivity = 'medium',
  dir?: string,
  receive?: (id: string) => boolean,
  discovery?: EventWatcherOptions['discovery'],
) {
  const store = new Store(':memory:');
  const provider = new FilterProvider();
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const woken: { owner: string; title: string; text: string; payload: string }[] = [];
  const watcher = new EventWatcher({
    ...(dir ? { dir } : {}),
    ...(discovery ? { discovery } : {}),
    provider,
    jobs: new Jobs({ store, open: null }),
    ready: () => true,
    proactivity: () => proactivity,
    rules: (owner) => (owner === 'anna' ? 'Mails der Bank nicht melden.' : ''),
    mainConversation: () => conversationId,
    wake: (owner, title, text, payload, id) => {
      woken.push({ owner, title, text, payload });
      return receive?.(id) ?? true;
    },
  });
  const jobs = () =>
    Object.values(store.objects)
      .filter((o): o is JarvObject<'job'> => o.kind === 'job')
      .filter((job) => job.data.watcher === 'event');
  return {
    watcher,
    provider,
    woken,
    source: { owner: 'anna', label: 'google anna@example.org' },
    jobs,
  };
}

const calendar = defineTool({
  name: 'list_calendar_events',
  description: 'Read calendar events',
  input: {},
  run: () => JSON.stringify([{ id: 'a', account: 'anna', title: 'Rechnung vorbereiten' }]),
});

it('prüft kommende Ereignisse stündlich, übergibt sie dem Eingang und merkt sie sich nach Neustart', async () => {
  vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z') });
  const dir = mkdtempSync(join(tmpdir(), 'jarv-discovery-'));
  const discovery = {
    owner: () => 'anna',
    intervalMinutes: () => 60,
    sources: (owner: string) => ({ owner, tools: [calendar], skills: [] }),
  };
  const first = setup('medium', dir, undefined, discovery);
  try {
    await first.watcher.discover();
    await first.watcher.discover();
    expect(first.provider.runs).toHaveLength(1);
    expect(first.woken).toHaveLength(0);
    first.watcher.close();

    const next = setup('medium', dir, undefined, discovery);
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      expect(next.woken).toHaveLength(1);
      expect(next.provider.runs[0]?.prompt).toContain('Mails der Bank nicht melden.');
      await vi.advanceTimersByTimeAsync(59 * 60_000);
      await next.watcher.discover();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(next.provider.runs).toHaveLength(2);
      expect(next.woken).toHaveLength(1);
    } finally {
      next.watcher.close();
    }
  } finally {
    first.watcher.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('bietet bei der Ereignissuche keine Schreibwerkzeuge an und akzeptiert nur gelesene Schlüssel', async () => {
  const write = vi.fn(() => 'geschrieben');
  const provider: AgentProvider = {
    async *run(input) {
      expect(input.tools.map(({ name }) => name)).toEqual([
        'list_calendar_events',
        'select_upcoming_event',
      ]);
      await input.tools[1]?.run({ key: 'a'.repeat(64) }, input.context);
      yield { type: 'done', sessionId: 'test' };
    },
  };
  const result = await discoverEvents(
    provider,
    {
      owner: 'anna',
      skills: [],
      tools: [
        calendar,
        defineTool({ name: 'create_calendar_event', description: 'Write', input: {}, run: write }),
      ],
    },
    'chat',
    '',
    new Set(),
    new Date(),
    new AbortController().signal,
  );
  expect(result).toEqual([]);
  expect(write).not.toHaveBeenCalled();
});

describe('Ereignis-Wächter', () => {
  it('weckt den Agenten nur für Wichtiges', async () => {
    const { watcher, provider, woken, source, jobs } = setup();
    await watcher.review(source, ['New mail from shop: "Rechnung" — bitte zahlen']);
    expect(woken).toHaveLength(1);
    expect(woken[0]).toMatchObject({ owner: 'anna', title: 'google anna@example.org' });
    expect(woken[0]?.text).toContain('- google anna@example.org: An invoice is due.');
    expect(woken[0]?.payload).toContain('Rechnung');
    expect(provider.runs[0]?.model).toBe('fast');
    expect(provider.runs[0]?.systemPrompt).toContain('Skip newsletters');
    expect(provider.runs[0]?.prompt).toContain(
      '## Rules of the person\nMails der Bank nicht melden.',
    );
    expect(jobs()).toHaveLength(1);

    await watcher.review(source, ['New mail from news: "Newsletter" — Angebote']);
    expect(woken).toHaveLength(1);
  });

  it('ist auf hoher Stufe großzügiger und schweigt auf niedriger', async () => {
    const high = setup('high');
    await high.watcher.review(high.source, ['x']);
    expect(high.provider.runs[0]?.systemPrompt).toContain('Report anything');

    const low = setup('low');
    await low.watcher.review(low.source, ['New mail: "Rechnung"']);
    expect(low.provider.runs).toHaveLength(0);
    expect(low.woken).toHaveLength(0);
  });

  it('prüft Meldungen je Person und Minute in einem Lauf', async () => {
    vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z') });
    const { watcher, provider, woken, source } = setup();
    watcher.news(source, ['"Rechnung" 1']);
    await vi.advanceTimersByTimeAsync(30_000);
    watcher.news({ ...source, label: 'Outlook' }, ['"Rechnung" 2']);
    watcher.news({ owner: 'paul', label: 'Outlook' }, ['"Rechnung" 3']);
    expect(woken).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(provider.runs).toHaveLength(2);
    expect(woken).toHaveLength(2);
    expect(woken[0]?.payload).toContain('"Rechnung" 1');
    expect(woken[0]?.payload).toContain('"Rechnung" 2');
    expect(woken[0]?.payload).not.toContain('"Rechnung" 3');
    watcher.news(source, ['"Rechnung" 4']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(woken[2]?.payload).toContain('"Rechnung" 4');
    watcher.close();
  });
});

it('stellt eine verschlüsselt vorgemerkte Meldung genau einmal wieder her', async () => {
  vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z') });
  const dir = mkdtempSync(join(tmpdir(), 'jarv-inbox-'));
  try {
    const first = setup('medium', dir);
    first.watcher.news(first.source, ['Rechnung 2']);
    first.watcher.close();
    expect(readFileSync(join(dir, 'ereignisse.json'), 'utf8')).not.toContain('Rechnung');
    const next = setup('medium', dir);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(next.woken).toHaveLength(1);
    expect(next.woken[0]?.payload).toContain('Rechnung 2');
    next.watcher.close();
    const last = setup('medium', dir);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(last.woken).toHaveLength(0);
    last.watcher.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('prüft einen wiederholten Connector-Batch nach einem Neustart nur einmal', async () => {
  vi.useFakeTimers();
  const dir = mkdtempSync(join(tmpdir(), 'jarv-replay-'));
  const batch = { connectorId: 'google-1', id: 'batch-1' };
  const first = setup('medium', dir);
  first.watcher.news(first.source, ['Rechnung'], batch);
  first.watcher.close();
  const next = setup('medium', dir);
  try {
    next.watcher.news(next.source, ['Rechnung'], batch);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(next.woken).toHaveLength(1);
    next.watcher.news(next.source, ['Rechnung'], batch);
    expect(next.provider.runs).toHaveLength(1);
  } finally {
    next.watcher.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('stellt nach einem Abbruch nach der Chatbuchung nur dieselbe Meldung erneut zu', async () => {
  vi.useFakeTimers();
  const dir = mkdtempSync(join(tmpdir(), 'jarv-delivery-'));
  const path = join(dir, 'chat.db');
  let chat = new Store(path);
  const conversationId = chat.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const attempts: string[] = [];
  function receive(id: string) {
    attempts.push(id);
    chat.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: { conversationId, role: 'event', text: 'Post' },
      },
      'system',
      { id, conversationId },
    );
    return true;
  }
  const first = setup('medium', dir, (id) => {
    receive(id);
    return false;
  });
  try {
    first.watcher.news(first.source, ['Rechnung']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(attempts).toHaveLength(1);
    first.watcher.close();
    chat.close();
    chat = new Store(path);
    const next = setup('medium', dir, receive);
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      expect(attempts).toEqual([attempts[0], attempts[0]]);
      expect(chat.messages(conversationId)).toHaveLength(1);
      expect(next.provider.runs).toHaveLength(0);
    } finally {
      next.watcher.close();
    }
  } finally {
    first.watcher.close();
    chat.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('prüft vor der Zustellung bei geänderter Entscheidung erneut', async () => {
  vi.useFakeTimers();
  const store = new Store(':memory:');
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { title: 'Test' } },
    'user',
  ).id;
  const provider = new FilterProvider();
  let decision = '';
  const wake = vi.fn(() => true).mockReturnValueOnce(false);
  const watcher = new EventWatcher({
    provider,
    jobs: new Jobs({ store, open: null }),
    ready: () => true,
    proactivity: () => 'medium',
    rules: () => decision,
    mainConversation: () => conversationId,
    wake,
  });
  try {
    await watcher.review({ owner: 'anna', label: 'Mail' }, ['Rechnung']);
    decision = 'Geändert';
    await vi.advanceTimersByTimeAsync(60050);
    expect(provider.runs).toHaveLength(2);
    expect(provider.runs[1]?.prompt).toContain(decision);
    expect(wake).toHaveBeenCalledTimes(2);
  } finally {
    watcher.close();
    store.close();
  }
});

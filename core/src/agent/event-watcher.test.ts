import type { EventDelivery, JarvObject, Proactivity } from '@jarvos/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Connector } from '../connectors/connectors.js';
import { Jobs } from '../jobs.js';
import { Store } from '../store.js';
import { EventWatcher } from './event-watcher.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';

/** Ein Anbieter, der Mails mit „Rechnung“ für wichtig hält. */
class FilterProvider implements AgentProvider {
  readonly runs: AgentRunInput[] = [];
  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    this.runs.push(input);
    if (input.prompt.includes('Rechnung')) {
      await input.tools[0]?.run({ note: 'An invoice is due.' }, input.context);
    }
    yield { type: 'done', sessionId: 'einmalig' };
  }
}

afterEach(() => {
  vi.useRealTimers();
});

function setup(proactivity: Proactivity = 'medium', delivery: EventDelivery = 'immediate') {
  const store = new Store(':memory:');
  const provider = new FilterProvider();
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const woken: { owner: string; title: string; text: string; payload: string }[] = [];
  const watcher = new EventWatcher({
    provider,
    jobs: new Jobs({ store, open: null }),
    ready: () => true,
    proactivity: () => proactivity,
    rules: (owner) => (owner === 'anna' ? 'Mails der Bank nicht melden.' : ''),
    delivery: () => delivery,
    timeZone: () => 'Europe/Berlin',
    mainConversation: () => conversationId,
    wake: (owner, title, text, payload) => woken.push({ owner, title, text, payload }),
  });
  const { id } = store.dispatch(
    {
      type: 'object.create',
      kind: 'connector',
      data: { owner: 'anna', provider: 'google', account: 'anna@example.org', services: ['mail'] },
    },
    'system',
  );
  const jobs = () =>
    Object.values(store.objects)
      .filter((o): o is JarvObject<'job'> => o.kind === 'job')
      .filter((job) => job.data.watcher === 'event');
  return { watcher, provider, woken, connector: store.get(id) as Connector, jobs };
}

describe('Ereignis-Wächter', () => {
  it('weckt den Agenten nur für Wichtiges', async () => {
    const { watcher, provider, woken, connector, jobs } = setup();
    await watcher.review(connector, ['New mail from shop: "Rechnung" — bitte zahlen']);
    expect(woken).toHaveLength(1);
    expect(woken[0]).toMatchObject({ owner: 'anna', title: 'anna@example.org' });
    expect(woken[0]?.text).toContain('- google anna@example.org: An invoice is due.');
    expect(woken[0]?.payload).toContain('Rechnung');
    expect(provider.runs[0]?.model).toBe('fast');
    expect(provider.runs[0]?.systemPrompt).toContain('Skip newsletters');
    expect(provider.runs[0]?.prompt).toContain(
      '## Rules of the person\nMails der Bank nicht melden.',
    );
    expect(jobs()).toHaveLength(1);

    await watcher.review(connector, ['New mail from news: "Newsletter" — Angebote']);
    expect(woken).toHaveLength(1);
  });

  it('ist auf hoher Stufe großzügiger und schweigt auf niedriger', async () => {
    const high = setup('high');
    await high.watcher.review(high.connector, ['x']);
    expect(high.provider.runs[0]?.systemPrompt).toContain('Report anything');

    const low = setup('low');
    await low.watcher.review(low.connector, ['New mail: "Rechnung"']);
    expect(low.provider.runs).toHaveLength(0);
    expect(low.woken).toHaveLength(0);
  });

  it('weckt höchstens alle 15 Minuten und sammelt dazwischen', async () => {
    vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z') });
    const { watcher, woken, connector } = setup();
    await watcher.review(connector, ['"Rechnung" 1']);
    await watcher.review(connector, ['"Rechnung" 2']);
    await watcher.review(connector, ['"Rechnung" 3']);
    expect(woken).toHaveLength(1);
    vi.advanceTimersByTime(15 * 60_000);
    expect(woken).toHaveLength(2);
    expect(woken[1]?.text.match(/An invoice is due/g)).toHaveLength(2);
    expect(woken[1]?.payload).toContain('"Rechnung" 2');
    expect(woken[1]?.payload).toContain('"Rechnung" 3');
    watcher.close();
  });

  it('meldet gebündelt morgens und abends', async () => {
    // 10:00 in Berlin; die nächste Sammelmeldung kommt um 18:00.
    vi.useFakeTimers({ now: new Date('2026-06-01T08:00:00Z') });
    const { watcher, woken, connector } = setup('medium', 'bundled');
    await watcher.review(connector, ['"Rechnung" 1']);
    expect(woken).toHaveLength(0);
    vi.advanceTimersByTime(8 * 60 * 60_000 - 1);
    expect(woken).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(woken).toHaveLength(1);
    watcher.close();
  });
});

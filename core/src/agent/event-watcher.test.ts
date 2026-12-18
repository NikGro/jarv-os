import type { JarvObject, Proactivity } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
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

function setup(proactivity: Proactivity = 'medium') {
  const store = new Store(':memory:');
  const provider = new FilterProvider();
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const woken: { owner: string; text: string; payload: string }[] = [];
  const watcher = new EventWatcher({
    provider,
    jobs: new Jobs({ store, open: null }),
    ready: () => true,
    proactivity: () => proactivity,
    mainConversation: () => conversationId,
    wake: (owner, _title, text, payload) => woken.push({ owner, text, payload }),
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
    expect(woken[0]).toMatchObject({ owner: 'anna' });
    expect(woken[0]?.text).toContain('- An invoice is due.');
    expect(woken[0]?.payload).toContain('Rechnung');
    expect(provider.runs[0]?.model).toBe('fast');
    expect(provider.runs[0]?.systemPrompt).toContain('Skip newsletters');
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
});

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Jobs } from '../jobs.js';
import { Store } from '../store.js';
import { SyncWatcher } from './sync-watcher.js';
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

function setup() {
  const store = new Store(':memory:');
  const provider = new GuideProvider();
  const watcher = new SyncWatcher({ store, provider, jobs: new Jobs({ store, open: null }) });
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
  return { watcher, provider, conversationId, context, run, create, jobs };
}

describe('SyncWatcher', () => {
  it('prüft Befehle eines Laufs und gibt Hinweise an den nächsten Lauf weiter', async () => {
    const { watcher, provider, conversationId, context, run, jobs } = setup();
    await run?.run(
      { command: 'crontab -l | { cat; echo "0 8 * * * report"; } | crontab -' },
      context,
    );
    await watcher.review(conversationId);

    expect(provider.runs[0]).toMatchObject({ model: 'fast', standalone: true });
    expect(watcher.takeNotes(conversationId)).toEqual(['crontab instead of create_schedule.']);
    expect(watcher.takeNotes(conversationId)).toEqual([]);
    expect(jobs()[0]?.data).toMatchObject({
      type: 'watcher',
      watcher: 'sync',
      state: 'done',
      output: 'crontab instead of create_schedule.',
    });
  });

  it('bleibt still, wenn der Lauf nichts im Arbeitsplatz getan hat', async () => {
    const { watcher, provider, conversationId, context, create, jobs } = setup();
    await create?.run({ title: 'Einkaufen' }, context);
    await watcher.review(conversationId);
    expect(provider.runs).toHaveLength(0);
    expect(jobs()).toHaveLength(0);
  });
});

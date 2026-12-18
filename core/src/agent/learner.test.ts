import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject } from '@jarvos/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Approvals } from '../approvals.js';
import { Jobs } from '../jobs.js';
import { Journal } from '../journal.js';
import { Knowledge } from '../knowledge.js';
import { Skills } from '../skills.js';
import { Store } from '../store.js';
import { ensureSettings } from '../proactive.js';
import { LEARN_DELAY_MS, Learner } from './learner.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';
import { createTools } from './tools.js';

/** Ein Anbieter, der die Werkzeuge des Wächters nach Vorgabe aufruft. */
class LearningProvider implements AgentProvider {
  readonly runs: AgentRunInput[] = [];
  constructor(private readonly calls: [string, Record<string, unknown>][]) {}

  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    this.runs.push(input);
    for (const [name, args] of this.calls) {
      const tool = input.tools.find((t) => t.name === name);
      if (tool) await tool.run(args, input.context);
    }
    yield { type: 'done', sessionId: 'einmalig' };
  }
}

function setup(calls: [string, Record<string, unknown>][] = []) {
  const dir = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'wissen');
  const store = new Store(':memory:');
  ensureSettings(store);
  const context = {
    store,
    knowledge: new Knowledge(dir),
    journal: new Journal(':memory:'),
    skills: new Skills(join(dir, 'skills')),
    approvals: new Approvals({ store, timeZone: () => 'Europe/Berlin' }),
  };
  const provider = new LearningProvider(calls);
  const learner = new Learner({
    ...context,
    provider,
    jobs: new Jobs({ store, open: null }),
    tools: createTools(context),
  });
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const say = (role: 'user' | 'agent', text: string) =>
    store.dispatch(
      { type: 'object.create', kind: 'message', data: { conversationId, role, text } },
      role,
    ).id;
  const message = (id: string) => store.get(id) as JarvObject<'message'>;
  return { ...context, provider, learner, conversationId, say, message };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Learner', () => {
  it('legt Gelerntes ab und vermerkt es an der letzten Antwort', async () => {
    const { learner, conversationId, say, message, knowledge, skills, provider, store } = setup([
      ['write_user_memory', { content: 'Fährt mit dem Rad zur Arbeit.' }],
      [
        'write_skill',
        {
          name: 'report-meter-reading',
          description: 'Zählerstand melden',
          instructions: '1. Portal öffnen',
        },
      ],
    ]);
    say('user', 'Ich fahr übrigens immer mit dem Rad.');
    const reply = say('agent', 'Gut zu wissen!');
    await learner.review(conversationId);

    expect(knowledge.read('user', 'anna')).toBe('Fährt mit dem Rad zur Arbeit.');
    expect(skills.list().map((s) => s.name)).toEqual(['report-meter-reading']);
    expect(message(reply).data.learned).toEqual([
      { kind: 'user', name: '' },
      { kind: 'skill', name: 'report-meter-reading' },
    ]);
    // Schnelles Modell, ohne Sitzung, nur die Werkzeuge fürs Lernen.
    const run = provider.runs[0];
    expect(run).toMatchObject({ model: 'fast', standalone: true, sessionId: null });
    expect(run?.tools.map((t) => t.name).sort()).toEqual([
      'read_skill',
      'write_skill',
      'write_user_memory',
    ]);
    expect(run?.prompt).toContain('User: Ich fahr übrigens immer mit dem Rad.');
    // Der Durchgang steht als Job im Arbeitsplatz.
    const job = Object.values(store.objects).find((o) => o.kind === 'job');
    expect(job?.data).toMatchObject({
      type: 'watcher',
      watcher: 'learning',
      state: 'done',
      output: 'User memory\nSkill: report-meter-reading',
    });
  });

  it('liest jede Nachricht nur einmal und lässt Antworten ohne Gelerntes unberührt', async () => {
    const { learner, conversationId, say, message, provider } = setup();
    say('user', 'Hallo');
    const reply = say('agent', 'Hallo!');
    await learner.review(conversationId);
    expect(message(reply).data.learned).toEqual([]);

    await learner.review(conversationId);
    expect(provider.runs).toHaveLength(1);

    say('user', 'Und jetzt?');
    say('agent', 'Jetzt nichts.');
    await learner.review(conversationId);
    expect(provider.runs).toHaveLength(2);
    expect(provider.runs[1]?.prompt).not.toContain('Hallo');
  });

  it('wartet nach der letzten Antwort, bis das Gespräch still ist', async () => {
    vi.useFakeTimers();
    const { learner, conversationId, say, provider } = setup();
    say('user', 'Eins');
    say('agent', 'Antwort');
    learner.schedule(conversationId);
    await vi.advanceTimersByTimeAsync(LEARN_DELAY_MS - 1000);
    learner.schedule(conversationId);
    await vi.advanceTimersByTimeAsync(LEARN_DELAY_MS - 1000);
    expect(provider.runs).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(provider.runs).toHaveLength(1);
    learner.close();
  });
});

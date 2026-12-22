import { describe, expect, it } from 'vitest';
import { Journal } from '../journal.js';
import { Store } from '../store.js';
import { searchPast, summarizeSearch } from './history-search.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';

describe('Verlaufssuche mit Archiv', () => {
  it('findet das ganze Archiv, auch Einträge ohne Gespräch', () => {
    const store = new Store(':memory:');
    const journal = new Journal(':memory:');
    const chat = store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { kind: 'main' } },
      'system',
    ).id;
    try {
      for (const [summary, conversationId] of [
        ['Koffer im Chat', chat],
        ['Koffer importiert', null],
      ] as const)
        journal.add({ kind: 'conversation', subject: '', summary, conversationId });
      const hits = searchPast(store, journal, 'Koffer');
      expect(hits.map((hit) => hit.excerpt).sort()).toEqual([
        'Koffer im Chat',
        'Koffer importiert',
      ]);
      expect(hits.every((hit) => hit.kind === 'archive')).toBe(true);
    } finally {
      journal.close();
      store.close();
    }
  });

  it('fasst Treffer mit dem schnellen Modell ohne Werkzeuge zusammen', async () => {
    const runs: AgentRunInput[] = [];
    const provider: AgentProvider = {
      async *run(input): AsyncIterable<AgentOutput> {
        runs.push(input);
        yield await Promise.resolve({ type: 'text', delta: 'Der Koffer ist eingepackt.' });
        yield { type: 'done', sessionId: 'einmalig' };
      },
    };
    expect(await summarizeSearch(provider, [], 'Koffer', 'de')).toBeNull();
    expect(runs).toHaveLength(0);
    const text = await summarizeSearch(
      provider,
      [
        {
          id: 'm',
          conversationId: 'chat',
          kind: 'message',
          title: '',
          excerpt: 'Koffer eingepackt.',
          at: '2026-12-20T08:00:00Z',
        },
      ],
      'Koffer',
      'de',
    );
    expect(text).toBe('Der Koffer ist eingepackt.');
    expect(runs[0]).toMatchObject({ model: 'fast', standalone: true, sessionId: null, tools: [] });
    expect(runs[0]?.prompt).toContain('Koffer eingepackt.');
  });
});

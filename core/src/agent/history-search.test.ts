import { describe, expect, it } from 'vitest';
import { Journal } from '../journal.js';
import { Store } from '../store.js';
import { searchPast, summarizeSearch } from './history-search.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';

describe('Verlaufssuche mit Archiv', () => {
  it('findet archivierte Gesprächsinhalte nur im eigenen oder gemeinsamen Gespräch', () => {
    const store = new Store(':memory:');
    const journal = new Journal(':memory:');
    const conversation = (owner: string | null) =>
      store.dispatch(
        { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner } },
        'system',
      ).id;
    try {
      journal.add({
        kind: 'conversation',
        subject: '',
        summary: 'Koffer Anna',
        conversationId: conversation('anna'),
      });
      journal.add({
        kind: 'conversation',
        subject: '',
        summary: 'Koffer Ben',
        conversationId: conversation('ben'),
      });
      journal.add({
        kind: 'conversation',
        subject: '',
        summary: 'Koffer gemeinsam',
        conversationId: conversation(null),
      });
      journal.add({
        kind: 'conversation',
        subject: '',
        summary: 'Koffer ohne Zuordnung',
        conversationId: null,
      });
      const hits = searchPast(store, journal, 'Koffer', 'anna');
      expect(hits.map((hit) => hit.excerpt)).toEqual(
        expect.arrayContaining(['Koffer Anna', 'Koffer gemeinsam']),
      );
      expect(hits).toHaveLength(2);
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
    expect(await summarizeSearch(provider, [], 'Koffer', 'anna', 'de')).toBeNull();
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
      'anna',
      'de',
    );
    expect(text).toBe('Der Koffer ist eingepackt.');
    expect(runs[0]).toMatchObject({ model: 'fast', standalone: true, sessionId: null, tools: [] });
    expect(runs[0]?.prompt).toContain('Koffer eingepackt.');
  });
});

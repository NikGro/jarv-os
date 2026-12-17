import { describe, expect, it } from 'vitest';
import { Journal, JOURNAL_EXCERPT } from './journal.js';

function createJournal(): Journal {
  let minute = 0;
  return new Journal(':memory:', () => new Date(Date.UTC(2026, 11, 16, 9, minute++)));
}

describe('Journal', () => {
  it('liefert die jüngsten Einträge in zeitlicher Reihenfolge', () => {
    const journal = createJournal();
    for (const request of ['eins', 'zwei', 'drei']) {
      journal.add({ channel: 'web', request, response: 'ok' });
    }
    expect(journal.recent(2).map((e) => e.request)).toEqual(['zwei', 'drei']);
    expect(journal.recent(1)[0]?.at).toBe('2026-12-16T09:02:00.000Z');
  });

  it('kürzt lange Texte und fasst Leerraum zusammen', () => {
    const journal = createJournal();
    const entry = journal.add({ channel: 'web', request: 'a\n\n  b', response: 'x'.repeat(1000) });
    expect(entry.request).toBe('a b');
    expect(entry.response).toHaveLength(JOURNAL_EXCERPT);
    expect(entry.response.endsWith('…')).toBe(true);
  });

  it('findet Einträge per Volltextsuche, auch mit Sonderzeichen in der Suche', () => {
    const journal = createJournal();
    journal.add({
      channel: 'web',
      request: 'Kinderfahrrad recherchieren',
      response: 'Drei Modelle gefunden',
    });
    journal.add({ channel: 'web', request: 'Wetter morgen?', response: 'Sonnig' });
    expect(journal.search('Modelle Kinderfahrrad').map((e) => e.request)).toEqual([
      'Kinderfahrrad recherchieren',
    ]);
    expect(journal.search('"sonnig" OR (')).toEqual([]);
    expect(journal.search('sonnig')).toHaveLength(1);
    expect(journal.search('   ')).toEqual([]);
  });
});

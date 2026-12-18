import { mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Journal, JOURNAL_EXCERPT, plainText } from './journal.js';

function createJournal(path = ':memory:'): Journal {
  let minute = 0;
  return new Journal(path, () => new Date(Date.UTC(2026, 11, 16, 9, minute++)));
}

describe('Journal', () => {
  it('liefert die jüngsten Einträge in zeitlicher Reihenfolge', () => {
    const journal = createJournal();
    for (const request of ['eins', 'zwei', 'drei']) {
      journal.add({ channel: 'web', conversationId: null, person: null, request, response: 'ok' });
    }
    expect(journal.recent(null, 2).map((e) => e.request)).toEqual(['zwei', 'drei']);
    expect(journal.recent(null, 1)[0]?.at).toBe('2026-12-16T09:02:00.000Z');
  });

  it('zeigt jeder Person ihre Einträge und die aus Gesprächen für alle', () => {
    const journal = createJournal();
    journal.add({
      channel: 'web',
      conversationId: null,
      person: 'anna',
      request: 'Annas Frage',
      response: 'ok',
    });
    journal.add({
      channel: 'web',
      conversationId: null,
      person: 'ben',
      request: 'Bens Frage',
      response: 'ok',
    });
    journal.add({
      channel: 'web',
      conversationId: null,
      person: null,
      request: 'Für alle',
      response: 'ok',
    });
    expect(journal.recent('anna', 10).map((e) => e.request)).toEqual(['Annas Frage', 'Für alle']);
    expect(journal.recent(null, 10).map((e) => e.request)).toEqual(['Für alle']);
    expect(journal.search('ben', 'Frage').map((e) => e.request)).toEqual(['Bens Frage']);
  });

  it('kürzt lange Texte und fasst Leerraum zusammen', () => {
    const journal = createJournal();
    const entry = journal.add({
      channel: 'web',
      conversationId: null,
      person: null,
      request: 'a\n\n  b',
      response: 'x'.repeat(1000),
    });
    expect(entry.request).toBe('a b');
    expect(entry.response).toHaveLength(JOURNAL_EXCERPT);
    expect(entry.response.endsWith('…')).toBe(true);
  });

  it('findet Einträge per Volltextsuche, auch mit Sonderzeichen in der Suche', () => {
    const journal = createJournal();
    journal.add({
      channel: 'web',
      conversationId: 'c1',
      person: null,
      request: 'Kinderfahrrad recherchieren',
      response: 'Drei Modelle gefunden',
    });
    journal.add({
      channel: 'web',
      conversationId: null,
      person: null,
      request: 'Wetter morgen?',
      response: 'Sonnig',
    });
    expect(journal.search(null, 'Modelle Kinderfahrrad').map((e) => e.request)).toEqual([
      'Kinderfahrrad recherchieren',
    ]);
    expect(journal.search(null, '"sonnig" OR (')).toEqual([]);
    expect(journal.search(null, 'sonnig')).toHaveLength(1);
    expect(journal.search(null, '   ')).toEqual([]);
  });

  it('durchsucht den vollen Text und liefert Ausschnitte um die Fundstelle', () => {
    const journal = createJournal();
    const long = `${'Vorrede '.repeat(200)}Die Seriennummer der Waschmaschine ist WM-4711. ${'Nachrede '.repeat(200)}`;
    const entry = journal.add({
      channel: 'web',
      conversationId: 'c1',
      person: null,
      request: 'Notier dir das',
      response: long,
    });
    expect(entry.response).toHaveLength(JOURNAL_EXCERPT);
    const [hit] = journal.search(null, 'Seriennummer');
    expect(hit?.conversationId).toBe('c1');
    expect(hit?.response).toContain('Seriennummer der Waschmaschine');
    expect(hit?.response.length).toBeLessThan(long.length / 4);
  });

  it('übernimmt ein Journal aus der Zeit vor den Konten', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'jarvos.db');
    const old = new DatabaseSync(path);
    old.exec(
      'CREATE VIRTUAL TABLE journal USING fts5(at UNINDEXED, channel UNINDEXED, request, response)',
    );
    old.prepare('INSERT INTO journal VALUES (?, ?, ?, ?)').run('2026-01-01', 'web', 'Alt', 'ok');
    old.close();
    const journal = createJournal(path);
    expect(journal.search('anna', 'Alt')).toMatchObject([{ request: 'Alt', conversationId: null }]);
    journal.close();
  });

  it('merkt sich, welches Ereignis geweckt hat, und zeigt Auszüge ohne Markdown', () => {
    const journal = createJournal();
    journal.add({
      channel: 'web',
      conversationId: null,
      person: null,
      source: 'process',
      request: 'Build',
      response: 'Das Paket liegt **beim Nachbarn**, siehe [Karte](https://example.com).',
    });
    expect(journal.recent(null, 1)[0]).toMatchObject({
      source: 'process',
      request: 'Build',
      response: 'Das Paket liegt beim Nachbarn, siehe Karte.',
    });
    expect(plainText('# Titel\n> Zitat mit `code`')).toBe('Titel\nZitat mit code');
    expect(plainText('Stand:\n```ui\n{"type":"progress","label":"Backup","value":60}\n```')).toBe(
      'Stand:\nBackup: 60 %',
    );
  });
});

import { mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Journal, JOURNAL_SUMMARY_LIMIT, plainText } from './journal.js';

function createJournal(path = ':memory:'): Journal {
  let minute = 0;
  return new Journal(path, () => new Date(Date.UTC(2026, 11, 16, 9, minute++)));
}

function conversation(summary: string, detail = '', conversationId: string | null = null) {
  return { kind: 'conversation' as const, conversationId, subject: '', summary, detail };
}

describe('Journal', () => {
  it('liefert die jüngsten Einträge in zeitlicher Reihenfolge, für alle gemeinsam', () => {
    const journal = createJournal();
    for (const summary of ['eins', 'zwei', 'drei']) journal.add(conversation(summary));
    expect(journal.recent(2).map((e) => e.summary)).toEqual(['zwei', 'drei']);
    expect(journal.recent(1)[0]?.at).toBe('2026-12-16T09:02:00.000Z');
    expect(journal.list({ limit: 10, before: 3 }).map((e) => e.summary)).toEqual(['zwei', 'eins']);
  });

  it('hält Helfer, Prozesse und Wächter mit ihrem Ausgang fest', () => {
    const journal = createJournal();
    journal.add({
      kind: 'process',
      state: 'failed',
      conversationId: 'c1',
      subject: 'Build',
      summary: 'Exit code 1.',
      detail: 'npm run build',
    });
    expect(journal.recent(1)[0]).toMatchObject({
      kind: 'process',
      state: 'failed',
      channel: null,
      conversationId: 'c1',
      subject: 'Build',
      summary: 'Exit code 1.',
      excerpt: '',
    });
    expect(journal.search('npm')[0]?.excerpt).toBe('npm run build');
  });

  it('weiß, wann ein Gespräch zuletzt zusammengefasst wurde', () => {
    const journal = createJournal();
    journal.add(conversation('Erst', '', 'c1'));
    journal.add({ kind: 'sync', conversationId: 'c1', subject: '', summary: 'Hinweis' });
    expect(journal.summarizedAt('c1')).toBe('2026-12-16T09:00:00.000Z');
    expect(journal.summarizedAt('c2')).toBeNull();
  });

  it('sucht sicher: Sonderzeichen sind Text, leere Suchen finden nichts', () => {
    const journal = createJournal();
    journal.add(conversation('Kinderfahrrad gesucht', 'Drei Modelle unter 150 €'));
    journal.add(conversation('Wetter', 'Morgen wird es sonnig'));
    expect(journal.search('Modelle Kinderfahrrad').map((e) => e.summary)).toEqual([
      'Kinderfahrrad gesucht',
    ]);
    expect(journal.search('"sonnig" OR (')).toEqual([]);
    expect(journal.search('sonnig')).toHaveLength(1);
    expect(journal.search('   ')).toEqual([]);
  });

  it('durchsucht den vollen Text und liefert Ausschnitte um die Fundstelle', () => {
    const journal = createJournal();
    const long = `${'Vorrede '.repeat(200)}Die Seriennummer der Waschmaschine ist WM-4711. ${'Nachrede '.repeat(200)}`;
    journal.add(conversation('Seriennummer notiert', long, 'c1'));
    const [hit] = journal.search('Waschmaschine');
    expect(hit?.conversationId).toBe('c1');
    expect(hit?.summary).toBe('Seriennummer notiert');
    expect(hit?.excerpt).toContain('Seriennummer der Waschmaschine');
    expect(hit?.excerpt.length).toBeLessThan(long.length / 4);
  });

  it('kürzt Zusammenfassungen und zeigt sie ohne Markdown', () => {
    const journal = createJournal();
    const entry = journal.add(conversation('Das Paket liegt **beim Nachbarn**, siehe [Karte](x).'));
    expect(entry.summary).toBe('Das Paket liegt beim Nachbarn, siehe Karte.');
    expect(journal.add(conversation('a'.repeat(2000))).summary).toHaveLength(JOURNAL_SUMMARY_LIMIT);
  });

  it('übernimmt ein älteres Journal mit Anfrage und Antwort je Lauf', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'jarvos.db');
    const old = new DatabaseSync(path);
    old.exec(
      'CREATE VIRTUAL TABLE journal USING fts5(at UNINDEXED, channel UNINDEXED, person UNINDEXED, conversation UNINDEXED, request, response, source UNINDEXED)',
    );
    old
      .prepare('INSERT INTO journal VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('2026-01-01T08:00:00.000Z', 'web', 'anna', 'c1', 'Alte Frage', 'Alte Antwort', '');
    old.close();
    const journal = createJournal(path);
    expect(journal.recent(5)).toMatchObject([
      { kind: 'conversation', channel: 'web', conversationId: 'c1', summary: 'Alte Frage' },
    ]);
    expect(journal.search('Antwort')).toHaveLength(1);
    journal.close();
  });

  it('macht aus Markdown lesbaren Text', () => {
    expect(plainText('# Titel\n> Zitat mit `Code`')).toBe('Titel\nZitat mit Code');
  });
});

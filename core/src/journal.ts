import { DatabaseSync } from 'node:sqlite';
import {
  uiBlocksToText,
  type Channel,
  type JobState,
  type JournalEntry,
  type JournalKind,
} from '@jarvos/schema';
import { Emitter } from './emitter.js';

export interface NewJournalEntry {
  kind: JournalKind;
  state?: JobState | null;
  channel?: Channel | null;
  conversationId: string | null;
  subject: string;
  summary: string;
  /** Der volle Text dahinter, nur für die Suche, etwa die Nachrichten eines Gesprächs. */
  detail?: string;
}

/** So lang wird eine Zusammenfassung höchstens. */
export const JOURNAL_SUMMARY_LIMIT = 600;
/** Wie viel vollen Text das Journal je Eintrag für die Suche aufhebt. */
export const JOURNAL_TEXT_LIMIT = 20_000;
/** Wie viele Zeichen ein Auszug ohne Zusammenfassung höchstens hat. */
export const JOURNAL_EXCERPT = 300;
/** Ungefähre Länge eines Suchtreffer-Ausschnitts in Wörtern. */
const SNIPPET_WORDS = 40;

const SCHEMA = `
  CREATE VIRTUAL TABLE IF NOT EXISTS journal USING fts5(
    at UNINDEXED,
    kind UNINDEXED,
    state UNINDEXED,
    channel UNINDEXED,
    conversation UNINDEXED,
    subject,
    summary,
    detail
  );
`;

interface JournalRow {
  rowid: number;
  at: string;
  kind: JournalKind;
  state: string;
  channel: string;
  conversation: string;
  subject: string;
  summary: string;
  excerpt?: string;
}

function toEntry(row: JournalRow): JournalEntry {
  const { rowid, at, kind, state, channel, conversation, subject, summary, excerpt = '' } = row;
  return {
    id: rowid,
    at,
    kind,
    state: (state || null) as JobState | null,
    channel: (channel || null) as Channel | null,
    conversationId: conversation || null,
    subject,
    summary,
    excerpt: plainText(excerpt),
  };
}

/** Macht aus Markdown lesbaren Text für Auszüge: Hervorhebungen, Code und Links ohne Zeichen. */
export function plainText(text: string): string {
  return uiBlocksToText(text)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`+)/g, '')
    .replace(/^\s{0,3}(#{1,6}|>)\s*/gm, '');
}

export function excerpt(text: string, length = JOURNAL_EXCERPT): string {
  const clean = plainText(text).replace(/\s+/g, ' ').trim();
  return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean;
}

/** Macht aus freiem Text eine sichere FTS5-Suche: jedes Wort als Phrase, alle müssen passen. */
function toFtsQuery(query: string): string {
  return query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `"${word.replaceAll('"', '""')}"`)
    .join(' ');
}

/**
 * Die gemeinsame Chronik des Haushalts: kurze Zusammenfassungen der Gespräche aller Personen
 * und was Helfer, Prozesse und Wächter getan haben. Nur das System schreibt hinein. Die
 * jüngsten Einträge bilden das Lagebild im Prompt; die Volltextsuche geht auch über den
 * vollen Text hinter jeder Zusammenfassung.
 */
export class Journal {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;
  /** Meldet jeden neuen Eintrag. */
  readonly changes = new Emitter();

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#db = new DatabaseSync(path);
    this.#migrate();
    this.#db.exec(SCHEMA);
    this.#now = now;
  }

  /** Quittung und Journalzeile sind auch bei einem Neustart untrennbar. */
  importOnce(id: string, entry: NewJournalEntry) {
    this.#db.exec(
      'CREATE TABLE IF NOT EXISTS imported_entries(id TEXT PRIMARY KEY);BEGIN IMMEDIATE',
    );
    try {
      const inserted = this.#db.prepare('INSERT OR IGNORE INTO imported_entries VALUES(?)').run(id);
      if (inserted.changes) this.add(entry);
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  add(entry: NewJournalEntry): JournalEntry {
    const row = {
      at: this.#now().toISOString(),
      kind: entry.kind,
      state: entry.state ?? '',
      channel: entry.channel ?? '',
      conversation: entry.conversationId ?? '',
      subject: entry.subject.trim().slice(0, 200),
      summary: excerpt(entry.summary, JOURNAL_SUMMARY_LIMIT),
    };
    const { lastInsertRowid } = this.#db
      .prepare(
        'INSERT INTO journal (at, kind, state, channel, conversation, subject, summary, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        row.at,
        row.kind,
        row.state,
        row.channel,
        row.conversation,
        row.subject,
        row.summary,
        (entry.detail ?? '').trim().slice(0, JOURNAL_TEXT_LIMIT),
      );
    this.changes.emit();
    return toEntry({ rowid: Number(lastInsertRowid), ...row });
  }

  /** Die jüngsten Einträge, älteste zuerst. */
  recent(limit: number): JournalEntry[] {
    return this.list({ limit }).reverse();
  }

  /** Einträge, neueste zuerst; mit `before` die nächste ältere Seite. */
  list({ limit, before }: { limit: number; before?: number | undefined }): JournalEntry[] {
    const rows = this.#db
      .prepare(
        'SELECT rowid, at, kind, state, channel, conversation, subject, summary FROM journal WHERE rowid < ? ORDER BY rowid DESC LIMIT ?',
      )
      .all(before ?? Number.MAX_SAFE_INTEGER, limit) as unknown as JournalRow[];
    return rows.map(toEntry);
  }

  /** Wann das Gespräch zuletzt zusammengefasst wurde; `null`, wenn noch nie. */
  summarizedAt(conversationId: string): string | null {
    const row = this.#db
      .prepare(
        "SELECT at FROM journal WHERE conversation = ? AND kind = 'conversation' ORDER BY rowid DESC LIMIT 1",
      )
      .get(conversationId) as { at: string } | undefined;
    return row?.at ?? null;
  }

  /**
   * Volltextsuche über Zusammenfassung und vollen Text, beste Treffer zuerst, jeweils mit
   * einem Ausschnitt rund um die Fundstelle.
   */
  search(query: string, limit = 20, conversationIds?: string[]): JournalEntry[] {
    const match = toFtsQuery(query);
    if (!match || conversationIds?.length === 0) return [];
    const rows = this.#db
      .prepare(
        `SELECT rowid, at, kind, state, channel, conversation, subject, summary,
           snippet(journal, -1, '', '', '…', ${String(SNIPPET_WORDS)}) AS excerpt
         FROM journal WHERE journal MATCH ?
           ${conversationIds ? 'AND conversation IN (SELECT value FROM json_each(?))' : ''}
         ORDER BY rank LIMIT ?`,
      )
      .all(
        match,
        ...(conversationIds ? [JSON.stringify(conversationIds)] : []),
        limit,
      ) as unknown as JournalRow[];
    return rows.map(toEntry);
  }

  /**
   * Bringt ein älteres Journal (je Lauf Anfrage und Antwort) auf die heutige Form: Jeder
   * Lauf wird ein Gesprächseintrag mit der Anfrage als Zusammenfassung und dem ganzen
   * Wortlaut für die Suche.
   */
  #migrate(): void {
    const present = new Set(
      (
        this.#db.prepare("SELECT name FROM pragma_table_info('journal')").all() as {
          name: string;
        }[]
      ).map((c) => c.name),
    );
    if (present.size === 0 || present.has('summary')) return;
    const column = (name: string) => (present.has(name) ? name : "''");
    this.#db.exec('ALTER TABLE journal RENAME TO journal_alt');
    this.#db.exec(SCHEMA);
    this.#db.exec(
      `INSERT INTO journal (rowid, at, kind, state, channel, conversation, subject, summary, detail)
       SELECT rowid, at, 'conversation', '', ${column('channel')}, ${column('conversation')}, '',
         substr(request, 1, ${String(JOURNAL_EXCERPT)}), request || char(10) || response
       FROM journal_alt;
       DROP TABLE journal_alt;`,
    );
  }

  close(): void {
    this.#db.close();
  }
}

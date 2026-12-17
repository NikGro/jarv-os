import { DatabaseSync } from 'node:sqlite';
import type { Channel, JournalEntry } from '@jarvos/schema';
import { Emitter } from './emitter.js';

export type NewJournalEntry = Omit<JournalEntry, 'id' | 'at'> & {
  /** Das Konto, dessen Gespräch es war; `null` bei Gesprächen für alle. */
  person: string | null;
};

/** Wessen Einträge gelesen werden: die einer Person und die für alle, sonst nur die für alle. */
export type JournalReader = string | null;

/** Wie viele Zeichen von Anfrage und Antwort Liste und Lagebild zeigen. */
export const JOURNAL_EXCERPT = 300;
/** Wie viel von Anfrage und Antwort das Journal für die Volltextsuche aufhebt. */
export const JOURNAL_TEXT_LIMIT = 20_000;
/** Ungefähre Länge eines Suchtreffer-Ausschnitts in Wörtern. */
const SNIPPET_WORDS = 40;

const COLUMNS = ['at', 'channel', 'person', 'conversation', 'request', 'response'] as const;

const SCHEMA = `
  CREATE VIRTUAL TABLE IF NOT EXISTS journal USING fts5(
    at UNINDEXED,
    channel UNINDEXED,
    person UNINDEXED,
    conversation UNINDEXED,
    request,
    response
  );
`;

interface JournalRow {
  rowid: number;
  at: string;
  channel: Channel;
  conversation: string;
  request: string;
  response: string;
}

/** Ein Eintrag für Liste und Lagebild: Anfrage und Antwort gekürzt. */
function toEntry(row: JournalRow): JournalEntry {
  const { rowid, at, channel, conversation, request, response } = row;
  return {
    id: rowid,
    at,
    channel,
    conversationId: conversation || null,
    request: excerpt(request),
    response: excerpt(response),
  };
}

export function excerpt(text: string, length = JOURNAL_EXCERPT): string {
  const clean = text.replace(/\s+/g, ' ').trim();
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
 * Die Chronik: was wann über welchen Kanal passiert ist. Nur das System schreibt hinein.
 * Jede Person sieht ihre eigenen Einträge und die aus Gesprächen für alle.
 * Die jüngsten Einträge bilden das Lagebild im Prompt, der Rest ist per Volltextsuche erreichbar.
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

  /** Hält ein abgeschlossenes Gespräch fest, mit vollem Text für die Suche. */
  add(entry: NewJournalEntry): JournalEntry {
    const row = {
      at: this.#now().toISOString(),
      channel: entry.channel,
      conversation: entry.conversationId ?? '',
      request: entry.request.trim().slice(0, JOURNAL_TEXT_LIMIT),
      response: entry.response.trim().slice(0, JOURNAL_TEXT_LIMIT),
    };
    const { lastInsertRowid } = this.#db
      .prepare(
        'INSERT INTO journal (at, channel, person, conversation, request, response) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(row.at, row.channel, entry.person ?? '', row.conversation, row.request, row.response);
    this.changes.emit();
    return toEntry({ rowid: Number(lastInsertRowid), ...row });
  }

  /** Die jüngsten Einträge, die `reader` sehen darf, älteste zuerst. */
  recent(reader: JournalReader, limit: number): JournalEntry[] {
    return this.list(reader, { limit }).reverse();
  }

  /** Einträge, neueste zuerst; mit `before` die nächste ältere Seite. */
  list(
    reader: JournalReader,
    { limit, before }: { limit: number; before?: number | undefined },
  ): JournalEntry[] {
    const rows = this.#db
      .prepare(
        "SELECT rowid, * FROM journal WHERE rowid < ? AND person IN (?, '') ORDER BY rowid DESC LIMIT ?",
      )
      .all(before ?? Number.MAX_SAFE_INTEGER, reader ?? '', limit) as unknown as JournalRow[];
    return rows.map(toEntry);
  }

  /**
   * Volltextsuche über den ganzen Text, beste Treffer zuerst. Statt gekürzter Texte kommen
   * Ausschnitte rund um die Fundstellen zurück.
   */
  search(reader: JournalReader, query: string, limit = 20): JournalEntry[] {
    const match = toFtsQuery(query);
    if (!match) return [];
    const snippet = (column: number) =>
      `snippet(journal, ${String(column)}, '', '', '…', ${String(SNIPPET_WORDS)})`;
    const rows = this.#db
      .prepare(
        `SELECT rowid, at, channel, conversation, ${snippet(4)} AS request, ${snippet(5)} AS response
         FROM journal WHERE journal MATCH ? AND person IN (?, '') ORDER BY rank LIMIT ?`,
      )
      .all(match, reader ?? '', limit) as unknown as JournalRow[];
    return rows.map((row) => ({
      id: row.rowid,
      at: row.at,
      channel: row.channel,
      conversationId: row.conversation || null,
      request: row.request,
      response: row.response,
    }));
  }

  /**
   * Bringt ein älteres Journal auf die aktuellen Spalten. Fehlende Spalten bleiben leer:
   * ohne `person` gilt ein Eintrag für alle, ohne `conversation` gehört er zu keinem Gespräch.
   */
  #migrate(): void {
    const present = new Set(
      (
        this.#db.prepare("SELECT name FROM pragma_table_info('journal')").all() as {
          name: string;
        }[]
      ).map((c) => c.name),
    );
    if (present.size === 0 || COLUMNS.every((c) => present.has(c))) return;
    const source = COLUMNS.map((c) => (present.has(c) ? c : "''")).join(', ');
    this.#db.exec('ALTER TABLE journal RENAME TO journal_alt');
    this.#db.exec(SCHEMA);
    this.#db.exec(
      `INSERT INTO journal (rowid, ${COLUMNS.join(', ')}) SELECT rowid, ${source} FROM journal_alt; DROP TABLE journal_alt;`,
    );
  }

  close(): void {
    this.#db.close();
  }
}

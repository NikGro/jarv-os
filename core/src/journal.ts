import { DatabaseSync } from 'node:sqlite';
import type { Channel, JournalEntry } from '@jarvos/schema';
import { Emitter } from './emitter.js';

export type NewJournalEntry = Omit<JournalEntry, 'id' | 'at'> & {
  /** Das Konto, dessen Gespräch es war; `null` bei Gesprächen für alle. */
  person: string | null;
};

/** Wessen Einträge gelesen werden: die einer Person und die für alle, sonst nur die für alle. */
export type JournalReader = string | null;

/** Wie viele Zeichen von Anfrage und Antwort ins Journal kommen. */
export const JOURNAL_EXCERPT = 300;

const SCHEMA = `
  CREATE VIRTUAL TABLE IF NOT EXISTS journal USING fts5(
    at UNINDEXED,
    channel UNINDEXED,
    person UNINDEXED,
    request,
    response
  );
`;

interface JournalRow {
  rowid: number;
  at: string;
  channel: Channel;
  person: string;
  request: string;
  response: string;
}

function toEntry(row: JournalRow): JournalEntry {
  const { rowid, at, channel, request, response } = row;
  return { id: rowid, at, channel, request, response };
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

  add(entry: NewJournalEntry): JournalEntry {
    const at = this.#now().toISOString();
    const request = excerpt(entry.request);
    const response = excerpt(entry.response);
    const { lastInsertRowid } = this.#db
      .prepare(
        'INSERT INTO journal (at, channel, person, request, response) VALUES (?, ?, ?, ?, ?)',
      )
      .run(at, entry.channel, entry.person ?? '', request, response);
    this.changes.emit();
    return { id: Number(lastInsertRowid), at, channel: entry.channel, request, response };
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

  /** Volltextsuche, beste Treffer zuerst. */
  search(reader: JournalReader, query: string, limit = 20): JournalEntry[] {
    const match = toFtsQuery(query);
    if (!match) return [];
    const rows = this.#db
      .prepare(
        "SELECT rowid, * FROM journal WHERE journal MATCH ? AND person IN (?, '') ORDER BY rank LIMIT ?",
      )
      .all(match, reader ?? '', limit) as unknown as JournalRow[];
    return rows.map(toEntry);
  }

  /** Ein Journal aus der Zeit vor den Konten bekommt die Spalte `person`; alte Einträge gelten für alle. */
  #migrate(): void {
    const columns = this.#db.prepare("SELECT name FROM pragma_table_info('journal')").all() as {
      name: string;
    }[];
    if (columns.length === 0 || columns.some((c) => c.name === 'person')) return;
    this.#db.exec('ALTER TABLE journal RENAME TO journal_alt');
    this.#db.exec(SCHEMA);
    this.#db.exec(
      "INSERT INTO journal (rowid, at, channel, person, request, response) SELECT rowid, at, channel, '', request, response FROM journal_alt; DROP TABLE journal_alt;",
    );
  }

  close(): void {
    this.#db.close();
  }
}

import { DatabaseSync } from 'node:sqlite';
import type { Channel, JournalEntry } from '@jarvos/schema';
import { Emitter } from './emitter.js';

export type NewJournalEntry = Omit<JournalEntry, 'id' | 'at'>;

/** Wie viele Zeichen von Anfrage und Antwort ins Journal kommen. */
export const JOURNAL_EXCERPT = 300;

const SCHEMA = `
  CREATE VIRTUAL TABLE IF NOT EXISTS journal USING fts5(
    at UNINDEXED,
    channel UNINDEXED,
    request,
    response
  );
`;

interface JournalRow {
  rowid: number;
  at: string;
  channel: Channel;
  request: string;
  response: string;
}

function toEntry(row: JournalRow): JournalEntry {
  const { rowid, ...rest } = row;
  return { id: rowid, ...rest };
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
 * Die jüngsten Einträge bilden das Lagebild im Prompt, der Rest ist per Volltextsuche erreichbar.
 */
export class Journal {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;
  /** Meldet jeden neuen Eintrag. */
  readonly changes = new Emitter();

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(SCHEMA);
    this.#now = now;
  }

  add(entry: NewJournalEntry): JournalEntry {
    const at = this.#now().toISOString();
    const request = excerpt(entry.request);
    const response = excerpt(entry.response);
    const { lastInsertRowid } = this.#db
      .prepare('INSERT INTO journal (at, channel, request, response) VALUES (?, ?, ?, ?)')
      .run(at, entry.channel, request, response);
    this.changes.emit();
    return { id: Number(lastInsertRowid), at, channel: entry.channel, request, response };
  }

  /** Die jüngsten Einträge, älteste zuerst. */
  recent(limit: number): JournalEntry[] {
    return this.list({ limit }).reverse();
  }

  /** Einträge, neueste zuerst; mit `before` die nächste ältere Seite. */
  list({ limit, before }: { limit: number; before?: number | undefined }): JournalEntry[] {
    const rows = this.#db
      .prepare('SELECT rowid, * FROM journal WHERE rowid < ? ORDER BY rowid DESC LIMIT ?')
      .all(before ?? Number.MAX_SAFE_INTEGER, limit) as unknown as JournalRow[];
    return rows.map(toEntry);
  }

  /** Volltextsuche, beste Treffer zuerst. */
  search(query: string, limit = 20): JournalEntry[] {
    const match = toFtsQuery(query);
    if (!match) return [];
    const rows = this.#db
      .prepare('SELECT rowid, * FROM journal WHERE journal MATCH ? ORDER BY rank LIMIT ?')
      .all(match, limit) as unknown as JournalRow[];
    return rows.map(toEntry);
  }

  close(): void {
    this.#db.close();
  }
}

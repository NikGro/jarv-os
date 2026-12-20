import type { DatabaseSync } from 'node:sqlite';
import type { HistoryHit } from '@jarvos/schema';

/**
 * Spiegelt sichtbare Nachrichten und Hintergrundarbeit in den Volltextindex.
 * Streaming-Antworten gelangen erst nach dem Abschluss in den Index.
 */
export function initializeHistory(db: DatabaseSync): void {
  const index = db.prepare("SELECT 1 FROM sqlite_master WHERE name='history_search'").get();
  if (index) return;
  const indexed = (row: string) => `(
    (${row}.kind='message'
      AND COALESCE(json_extract(${row}.data,'$.status'),'done') <> 'streaming'
      AND COALESCE(json_extract(${row}.data,'$.event.source'),'') NOT IN ('heartbeat','connector'))
    OR ${row}.kind='job'
  )`;
  const content = (row: string) => `CASE ${row}.kind
    WHEN 'message' THEN COALESCE(json_extract(${row}.data,'$.text'),'')
    ELSE COALESCE(json_extract(${row}.data,'$.title'),'') || ' ' ||
      COALESCE(json_extract(${row}.data,'$.output'),'')
  END`;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      CREATE TABLE history_keys (id INTEGER PRIMARY KEY, object_id TEXT NOT NULL UNIQUE);
      CREATE VIRTUAL TABLE history_search USING fts5(content);
      INSERT INTO history_keys (object_id)
        SELECT o.id FROM objects o WHERE ${indexed('o')};
      INSERT INTO history_search (rowid, content)
        SELECT k.id, ${content('o')} FROM history_keys k JOIN objects o ON o.id=k.object_id;
      CREATE TRIGGER history_search_insert AFTER INSERT ON objects WHEN ${indexed('new')}
      BEGIN
        INSERT INTO history_keys (object_id) VALUES (new.id);
        INSERT INTO history_search (rowid, content)
          SELECT id, ${content('new')} FROM history_keys WHERE object_id=new.id;
      END;
      CREATE TRIGGER history_search_update AFTER UPDATE ON objects
      WHEN ${indexed('old')} OR ${indexed('new')}
      BEGIN
        DELETE FROM history_search WHERE rowid=(SELECT id FROM history_keys WHERE object_id=old.id);
        INSERT INTO history_keys (object_id) SELECT new.id WHERE ${indexed('new')}
          ON CONFLICT(object_id) DO NOTHING;
        INSERT INTO history_search (rowid, content)
          SELECT id, ${content('new')} FROM history_keys WHERE object_id=new.id AND ${indexed('new')};
      END;
      CREATE TRIGGER history_search_delete AFTER DELETE ON objects WHEN old.kind IN ('message','job')
      BEGIN
        DELETE FROM history_search WHERE rowid=(SELECT id FROM history_keys WHERE object_id=old.id);
        DELETE FROM history_keys WHERE object_id=old.id;
      END;
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function searchHistory(db: DatabaseSync, query: string, accountId: string): HistoryHit[] {
  const terms = query.trim().split(/\s+/).filter(Boolean).slice(0, 20);
  if (!terms.length) return [];
  const phrases = terms.map((term) => '"' + term.replaceAll('"', '""') + '"').join(' ');
  return db
    .prepare(
      `SELECT item.id, item.kind, item.created_at AS at, thread.id AS conversationId,
        COALESCE(json_extract(thread.data,'$.title'),'') AS title,
        snippet(history_search,0,'','','…',32) AS excerpt
       FROM history_search
       JOIN history_keys k ON k.id=history_search.rowid
       JOIN objects item ON item.id=k.object_id
       JOIN objects thread ON thread.id=json_extract(item.data,'$.conversationId')
       WHERE history_search MATCH ? AND thread.kind='conversation'
         AND (json_extract(thread.data,'$.owner') IS NULL OR json_extract(thread.data,'$.owner')=?)
       ORDER BY rank, item.created_at DESC LIMIT 40`,
    )
    .all(phrases, accountId) as unknown as HistoryHit[];
}

export function recentActivity(db: DatabaseSync, accountId: string | null): string[] {
  const rows = db
    .prepare(
      `WITH conversations AS (
         SELECT id, created_at, json_extract(data,'$.title') AS title
         FROM objects WHERE kind='conversation'
           AND (json_extract(data,'$.owner') IS NULL OR json_extract(data,'$.owner')=?)
       )
       SELECT title, 'conversation' AS kind, COALESCE((
         SELECT created_at FROM objects WHERE kind='message'
           AND json_extract(data,'$.conversationId')=conversations.id
         ORDER BY created_at DESC LIMIT 1
       ), created_at) AS at FROM conversations
       UNION ALL
       SELECT json_extract(job.data,'$.title'), 'job', job.updated_at
       FROM objects job JOIN conversations c ON json_extract(job.data,'$.conversationId')=c.id
       WHERE job.kind='job'
       ORDER BY at DESC LIMIT 10`,
    )
    .all(accountId) as { title: string | null; kind: string; at: string }[];
  return rows.map(
    ({ title, kind, at }) => `- ${at.slice(0, 16).replace('T', ' ')} ${kind}: ${title || 'Chat'}`,
  );
}

import { DatabaseSync } from 'node:sqlite';
import { initializeHistory, recentActivity, searchHistory } from './history.js';
import { nextRun } from './time.js';
import {
  Action,
  createId,
  diff,
  HISTORY_PAGE,
  objectKinds,
  parseObjectData,
  pointer,
  type Actor,
  type JarvEvent,
  type JarvObject,
  type NewEvent,
  type ObjectKind,
  type HistoryPage,
  type ObjectMap,
  type PatchOperation,
} from '@jarvos/schema';

/** Fehler, die auf eine ungültige Aktion zurückgehen (nicht auf einen Fehler im Core). */
export class ActionError extends Error {}

export interface DispatchResult {
  event: JarvEvent;
  ops: PatchOperation[];
  id: string;
}

type ConnectorDispatch = { id: string; conversationId: string } | { requestId: string };

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    type TEXT NOT NULL,
    object_id TEXT NOT NULL,
    payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stream_checkpoints (id TEXT PRIMARY KEY, seq INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS objects (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    rev INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS connector_deliveries (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
    message_id TEXT UNIQUE,
    started INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS connector_deliveries_pending ON connector_deliveries(started)
    WHERE started=0;
`;

interface ObjectRow {
  id: string;
  kind: ObjectKind;
  rev: number;
  created_at: string;
  updated_at: string;
  data: string;
}

/**
 * Liest ein Objekt aus der Datenbank. Die Daten laufen dabei durch das Schema, so bekommen
 * Objekte aus älteren Versionen die Standardwerte neuer Felder. Passt ein Datensatz nicht
 * mehr zum Schema, bleibt er unverändert, statt verloren zu gehen.
 */
function toObject(row: ObjectRow): JarvObject {
  const raw = JSON.parse(row.data) as JarvObject['data'];
  let data = raw;
  try {
    data = parseObjectData(row.kind, raw);
  } catch {
    // unverändert lassen
  }
  return {
    id: row.id,
    kind: row.kind,
    rev: row.rev,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    data,
  };
}

/**
 * Die eine Wahrheit: Jede Änderung wird als Event ins Log geschrieben und in die
 * Objekt-Tabelle projiziert, beides in einer Transaktion.
 */
export class Store {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;
  readonly #listeners = new Set<(result: DispatchResult) => void>();

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(
      'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;',
    );
    this.#db.exec(SCHEMA);
    this.#db.exec(
      "CREATE INDEX IF NOT EXISTS idx_kind ON objects(kind); CREATE INDEX IF NOT EXISTS idx_messages_chat ON objects(json_extract(data,'$.conversationId'),created_at) WHERE kind='message';",
    );
    this.#dropRetiredKinds();
    initializeHistory(this.#db);
    this.#restoreInterim();
    this.#now = now;
  }

  get seq(): number {
    const row = this.#db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM events').get() as {
      seq: number;
    };
    return row.seq;
  }

  get objects(): ObjectMap {
    const rows = this.#db.prepare('SELECT * FROM objects').all() as unknown as ObjectRow[];
    return Object.fromEntries(rows.map((row) => [row.id, toObject(row)]));
  }

  /**
   * Der Zustand für einen Client, der sich verbindet: alles außer dem alten Teil der Verläufe.
   * Offene Rückfragen und Formulare gehören immer dazu; sie stehen am Ende des Gesprächs.
   * So bleibt das Verbinden schnell, egal wie lang die Gespräche werden.
   */
  snapshot(): { objects: ObjectMap; older: string[] } {
    const rows = this.#db
      .prepare(
        `SELECT * FROM objects WHERE kind NOT IN ('message', 'approval', 'secret_request', 'file')
         OR (kind IN ('approval', 'secret_request') AND json_extract(data,'$.state')='pending')`,
      )
      .all() as unknown as ObjectRow[];
    const objects: ObjectMap = Object.fromEntries(rows.map((row) => [row.id, toObject(row)]));
    const older: string[] = [];
    for (const { id } of this.byKind('conversation')) {
      const page = this.history(id);
      Object.assign(objects, page.objects);
      if (page.older) older.push(id);
    }
    return { objects, older };
  }

  /**
   * Die jüngsten Nachrichten eines Gesprächs, vor `before`, falls angegeben, samt den Objekten,
   * auf die sie verweisen. Mit `until` reicht das Stück bis kurz vor diese Nachricht zurück.
   */
  history(conversationId: string, before?: string, until?: string): HistoryPage {
    const inConversation = "kind='message' AND json_extract(data,'$.conversationId')=?";
    const position = '(SELECT created_at,rowid FROM objects WHERE id=?)';
    const { distance } = this.#db
      .prepare(
        `SELECT COUNT(*) AS distance FROM objects WHERE ${inConversation}
         AND (created_at,rowid)>=${position} AND (created_at,rowid)<${position}`,
      )
      .get(conversationId, until ?? null, before ?? null) as { distance: number };
    const limit = distance + HISTORY_PAGE;
    const rows = this.#db
      .prepare(
        `SELECT * FROM objects WHERE ${inConversation}
         ${before ? `AND (created_at,rowid)<${position}` : ''}
         ORDER BY created_at DESC,rowid DESC LIMIT ?`,
      )
      .all(conversationId, ...(before ? [before] : []), limit + 1) as unknown as ObjectRow[];
    const objects: ObjectMap = {};
    for (const message of rows.slice(0, limit).reverse().map(toObject)) {
      objects[message.id] = message;
      for (const { id } of (message as JarvObject<'message'>).data.attachments) {
        const attached = this.get(id);
        if (attached) objects[id] = attached;
      }
    }
    return { objects, older: rows.length > limit };
  }

  byKind<K extends ObjectKind>(kind: K): JarvObject<K>[] {
    const rows = this.#db
      .prepare('SELECT * FROM objects WHERE kind=?')
      .all(kind) as unknown as ObjectRow[];
    return rows.map(toObject) as JarvObject<K>[];
  }

  messages(conversationId: string): JarvObject<'message'>[] {
    const rows = this.#db
      .prepare(
        "SELECT * FROM objects WHERE kind='message' AND json_extract(data,'$.conversationId')=? ORDER BY created_at,rowid",
      )
      .all(conversationId) as unknown as ObjectRow[];
    return rows.map(toObject) as JarvObject<'message'>[];
  }

  /** Nur bei einer im Hauptchat verknüpften Aufgabe. Keine Agentenantworten,
   * Werkzeugausgaben oder gelöschten Nachrichten aus der Historie rekonstruieren. */
  taskDialogue(task: JarvObject<'task'>, conversationId: string) {
    const since = new Date(Date.parse(task.createdAt) - 15 * 60_000).toISOString();
    const linked = this.#db
      .prepare(
        `
      SELECT 1 FROM objects m WHERE kind='message' AND json_extract(data,'$.conversationId')=?
        AND created_at BETWEEN ? AND ? AND json_extract(data,'$.role')='agent'
        AND EXISTS (SELECT 1 FROM json_each(m.data,'$.attachments') a
          WHERE CASE WHEN a.type='object' THEN json_extract(a.value,'$.id') ELSE a.value END=?)
      LIMIT 1`,
      )
      .get(conversationId, since, task.createdAt, task.id);
    if (!linked) return undefined;
    // Keep later corrections in order. Never clip a qualification or a revocation.
    const rows = this.#db
      .prepare(
        `
      SELECT created_at AS at, json_extract(data,'$.text') AS text FROM objects
      WHERE kind='message' AND json_extract(data,'$.conversationId')=? AND created_at>=?
        AND json_extract(data,'$.role')='user'
      ORDER BY created_at DESC,rowid DESC LIMIT 7`,
      )
      .all(conversationId, since) as { at: string; text: string }[];
    if (
      !rows.length ||
      rows.length > 6 ||
      rows.some((r) => !r.text.trim()) ||
      !rows.some((r) => r.at <= task.createdAt) ||
      rows.reduce((n, r) => n + r.text.length, 0) > 3000
    )
      return undefined;
    return { created: task.createdAt, userMessages: rows.reverse() };
  }

  previousInteraction(id: string): string | undefined {
    const row = this.#db
      .prepare(
        `SELECT created_at FROM objects WHERE kind='message'
      AND rowid < (SELECT rowid FROM objects WHERE id=?) AND json_extract(data,'$.role')='user'
      ORDER BY rowid DESC LIMIT 1`,
      )
      .get(id) as { created_at: string } | undefined;
    return row?.created_at;
  }

  messageStats(conversationId: string): { count: number; latest: string | null } {
    return this.#db
      .prepare(
        "SELECT COUNT(*) AS count, MAX(created_at) AS latest FROM objects WHERE kind='message' AND json_extract(data,'$.conversationId')=?",
      )
      .get(conversationId) as { count: number; latest: string | null };
  }

  recentChatMessages(conversationId: string, limit: number): JarvObject<'message'>[] {
    const rows = this.#db
      .prepare(
        `SELECT * FROM objects WHERE kind='message' AND json_extract(data,'$.conversationId')=?
         AND json_extract(data,'$.role')<>'event'
         AND COALESCE(json_extract(data,'$.status'),'done')<>'streaming'
         AND json_extract(data,'$.text')<>''
         ORDER BY created_at DESC,rowid DESC LIMIT ?`,
      )
      .all(conversationId, limit) as unknown as ObjectRow[];
    return rows.reverse().map(toObject) as JarvObject<'message'>[];
  }

  get(id: string): JarvObject | undefined {
    const row = this.#db.prepare('SELECT * FROM objects WHERE id = ?').get(id) as
      ObjectRow | undefined;
    return row && toObject(row);
  }

  /** Alle Events nach `seq`, z. B. für das Journal oder zum Nachholen. */
  eventsSince(seq: number): JarvEvent[] {
    const rows = this.#db
      .prepare('SELECT seq, payload FROM events WHERE seq > ? ORDER BY seq')
      .all(seq) as { seq: number; payload: string }[];
    return rows.map((row) => ({ ...(JSON.parse(row.payload) as JarvEvent), seq: row.seq }));
  }

  /** Löscht Events, die älter als `before` sind; das jüngste bleibt, weil `seq` daran hängt. */
  pruneEvents(before: Date): void {
    this.#db
      .prepare(
        `DELETE FROM events WHERE seq < COALESCE(
           (SELECT seq FROM events WHERE at >= ? ORDER BY seq LIMIT 1), (SELECT MAX(seq) FROM events))`,
      )
      .run(before.toISOString());
  }

  /** Prüft und führt eine Aktion aus. Wirft `ActionError`, wenn sie ungültig ist. */
  dispatch(input: unknown, actor: Actor): DispatchResult;
  dispatch(input: unknown, actor: Actor, delivery: ConnectorDispatch): DispatchResult | null;
  dispatch(input: unknown, actor: Actor, delivery?: ConnectorDispatch): DispatchResult | null {
    const parsed = Action.safeParse(input);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0]?.message ?? 'Ungültig');
    const action = parsed.data;
    this.#db.exec('BEGIN IMMEDIATE');
    let result: DispatchResult;
    try {
      if (delivery && !this.#claimConnectorDispatch(delivery)) {
        this.#db.exec('COMMIT');
        return null;
      }
      result = this.#apply(action, actor);
      if (delivery && 'id' in delivery)
        this.#db
          .prepare('UPDATE connector_deliveries SET message_id=? WHERE id=?')
          .run(result.id, delivery.id);
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
    this.#notify(result);
    return result;
  }

  /** Löschen und Einreihen müssen gemeinsam gelingen, auch bei einem Neustart. */
  deliverWaiting(id: string): JarvObject<'message'> {
    const waiting = this.get(id) as JarvObject<'waiting_message'> | undefined;
    if (waiting?.kind !== 'waiting_message')
      throw new ActionError('Nachricht nicht mehr verfügbar.');
    const { conversationId, text, context } = waiting.data;
    let removed: DispatchResult, added: DispatchResult;
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      removed = this.#apply({ type: 'object.delete', id }, 'system');
      added = this.#apply(
        {
          type: 'object.create',
          kind: 'message',
          data: { conversationId, text, context, role: 'user' },
        },
        'system',
      );
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
    const message = this.get(added.id) as JarvObject<'message'>;
    this.#notify(removed);
    this.#notify(added);
    return message;
  }

  #notify(result: DispatchResult) {
    for (const listener of this.#listeners) {
      try {
        listener(result);
      } catch (error) {
        console.error('Fehler im Store-Beobachter', error);
      }
    }
  }

  #claimConnectorDispatch(delivery: ConnectorDispatch): boolean {
    if ('id' in delivery) {
      return (
        this.#db
          .prepare(
            'INSERT INTO connector_deliveries (id, conversation_id) VALUES (?, ?) ON CONFLICT(id) DO NOTHING',
          )
          .run(delivery.id, delivery.conversationId).changes > 0
      );
    }
    const receipt = this.#db
      .prepare('SELECT started FROM connector_deliveries WHERE message_id=?')
      .get(delivery.requestId);
    if (!receipt) return true;
    if (receipt.started === 1) return false;
    this.#db
      .prepare('UPDATE connector_deliveries SET started=1 WHERE message_id=?')
      .run(delivery.requestId);
    return true;
  }

  pendingEventMessages(): JarvObject<'message'>[] {
    const rows = this.#db
      .prepare(
        'SELECT o.* FROM connector_deliveries d JOIN objects o ON o.id=d.message_id WHERE d.started=0 ORDER BY d.rowid',
      )
      .all() as unknown as ObjectRow[];
    return rows.map(toObject) as JarvObject<'message'>[];
  }

  searchHistory(query: string) {
    return searchHistory(this.#db, query);
  }

  recentActivity(currentConversation: string): string[] {
    return recentActivity(this.#db, currentConversation);
  }

  /** Meldet jede erfolgreiche Änderung, egal ob von einem Client, dem Agenten oder dem System. */
  subscribe(listener: (result: DispatchResult) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  close(): void {
    this.#db.close();
  }

  /**
   * Objektarten, die es nicht mehr gibt (z. B. Listen), verschwinden aus dem Zustand.
   */
  #dropRetiredKinds(): void {
    const kinds = Object.keys(objectKinds);
    this.#db
      .prepare(`DELETE FROM objects WHERE kind NOT IN (${kinds.map(() => '?').join(', ')})`)
      .run(...kinds);
  }

  /**
   * Bis 2026.12.8 stand neben der Antwort, was der Agent vor einem Werkzeug schrieb (`interim`).
   * Es gehört zur Antwort und kommt an ihren Anfang.
   */
  #restoreInterim(): void {
    const rows = this.#db
      .prepare(
        "SELECT id,data FROM objects WHERE kind='message' AND json_type(data,'$.interim')='array'",
      )
      .all() as { id: string; data: string }[];
    const update = this.#db.prepare('UPDATE objects SET data=? WHERE id=?');
    for (const row of rows) {
      const { interim, ...data } = JSON.parse(row.data) as JarvObject<'message'>['data'] & {
        interim: { text: string }[];
      };
      const before = interim.map(({ text }) => `${text}\n\n`).join('');
      data.text = before + data.text;
      data.attachments = data.attachments.map((attachment) => ({
        ...attachment,
        at: attachment.at === null ? null : attachment.at + before.length,
      }));
      update.run(JSON.stringify(data), row.id);
    }
  }

  #apply(action: Action, actor: Actor): DispatchResult {
    const at = this.#now().toISOString();
    switch (action.type) {
      case 'object.create': {
        const object: JarvObject = {
          id: createId(),
          kind: action.kind,
          rev: 1,
          createdAt: at,
          updatedAt: at,
          data: this.#validate(action.kind, action.data),
        };
        if (actor !== 'system' && object.kind === 'schedule') {
          const schedule = (object as JarvObject<'schedule'>).data;
          this.#validateScheduleDate(schedule, at);
          this.#validateScheduleTask(schedule);
        }
        this.#write(object);
        const event = this.#log({ at, actor, type: 'object.created', object });
        return {
          event,
          id: object.id,
          ops: [{ op: 'add', path: pointer(object.id), value: object }],
        };
      }
      case 'object.update': {
        const current = this.#require(action.id);
        if (action.rev !== undefined && action.rev !== current.rev) {
          throw new ActionError(`Konflikt: Objekt hat Revision ${String(current.rev)}`);
        }
        const data = { ...current.data, ...action.changes };
        if (current.kind === 'task' && action.changes.status === undefined) {
          const task = current as JarvObject<'task'>;
          const { done, mode } = action.changes;
          if (typeof done === 'boolean') {
            Object.assign(data, {
              status: done ? 'closed' : mode === 'waiting' ? 'paused' : 'open',
            });
          } else if (
            task.data.status !== 'closed' &&
            (mode === 'waiting' || mode === 'background' || mode === 'together')
          ) {
            Object.assign(data, { status: mode === 'waiting' ? 'paused' : 'open' });
          }
        }
        if (
          actor !== 'system' &&
          current.kind === 'schedule' &&
          ('repeat' in action.changes || 'taskId' in action.changes)
        ) {
          const schedule = this.#validate('schedule', data) as JarvObject<'schedule'>['data'];
          if ('repeat' in action.changes) this.#validateScheduleDate(schedule, at);
          this.#validateScheduleTask(schedule);
        }
        return this.#update(current, data, at, actor);
      }
      case 'object.delete': {
        const object = this.#require(action.id);
        // Ein Gespräch nimmt seine Nachrichten, Rückfragen, Passwort-Bitten und Jobs mit; das eine Event steht für alles.
        const dependents =
          object.kind === 'conversation'
            ? (
                this.#db
                  .prepare(
                    "SELECT id FROM objects WHERE kind IN ('message', 'waiting_message', 'approval', 'secret_request', 'file', 'job') AND json_extract(data, '$.conversationId') = ?",
                  )
                  .all(object.id) as { id: string }[]
              ).map((row) => row.id)
            : [];
        const ids = [...dependents, object.id];
        const remove = this.#db.prepare('DELETE FROM objects WHERE id = ?');
        for (const id of ids) {
          this.#clearCheckpoint(id);
          remove.run(id);
        }
        const event = this.#log({ at, actor, type: 'object.deleted', id: object.id });
        return {
          event,
          id: object.id,
          ops: ids.map((id) => ({ op: 'remove' as const, path: pointer(id) })),
        };
      }
    }
  }

  #clearCheckpoint(id: string) {
    this.#db
      .prepare('DELETE FROM events WHERE seq=(SELECT seq FROM stream_checkpoints WHERE id=?)')
      .run(id);
    this.#db.prepare('DELETE FROM stream_checkpoints WHERE id=?').run(id);
  }

  #update(current: JarvObject, data: unknown, at: string, actor: Actor): DispatchResult {
    const object: JarvObject = {
      ...current,
      rev: current.rev + 1,
      updatedAt: at,
      data: this.#validate(current.kind, data),
    };
    this.#write(object);
    const event = this.#log({ at, actor, type: 'object.updated', object });
    // Nur der jüngste Zwischenstand bleibt neben Anlage und endgültiger Antwort.
    if (
      object.kind === 'message' &&
      (current as JarvObject<'message'>).data.status === 'streaming'
    ) {
      this.#clearCheckpoint(object.id);
      if ((object as JarvObject<'message'>).data.status === 'streaming')
        this.#db.prepare('INSERT INTO stream_checkpoints VALUES(?,?)').run(object.id, event.seq);
    }
    return { event, id: object.id, ops: diff(current, object, [object.id]) };
  }

  #validate(kind: ObjectKind, data: unknown): JarvObject['data'] {
    try {
      return parseObjectData(kind, data);
    } catch (error) {
      throw new ActionError(error instanceof Error ? error.message : 'Ungültige Daten');
    }
  }

  #require(id: string): JarvObject {
    const object = this.get(id);
    if (!object) throw new ActionError(`Objekt nicht gefunden: ${id}`);
    return object;
  }

  #validateScheduleDate(data: JarvObject<'schedule'>['data'], now: string): void {
    if (data.repeat.type === 'once' && Date.parse(data.repeat.at) <= Date.parse(now))
      throw new ActionError('Ein einmaliger Auslöser braucht einen Zeitpunkt in der Zukunft.');
    if (data.repeat.type === 'cron' && !nextRun(data.repeat, new Date(now), 'UTC', null))
      throw new ActionError('Der Cron-Ausdruck ist ungültig oder hat keinen nächsten Zeitpunkt.');
  }

  #validateScheduleTask(schedule: JarvObject<'schedule'>['data']): void {
    if (!schedule.taskId) return;
    if (schedule.repeat.type !== 'once')
      throw new ActionError('Eine Aufgabenfortsetzung braucht einen einmaligen Auslöser.');
    const task = this.get(schedule.taskId) as JarvObject<'task'> | undefined;
    if (task?.kind !== 'task' || task.data.status === 'closed')
      throw new ActionError('Aufgabe nicht gefunden oder bereits geschlossen.');
  }

  #write(object: JarvObject): void {
    this.#db
      .prepare(
        `INSERT INTO objects (id, kind, rev, created_at, updated_at, data)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, updated_at = excluded.updated_at,
           data = excluded.data`,
      )
      .run(
        object.id,
        object.kind,
        object.rev,
        object.createdAt,
        object.updatedAt,
        JSON.stringify(object.data),
      );
  }

  #log(event: NewEvent): JarvEvent {
    const objectId = 'object' in event ? event.object.id : event.id;
    const result = this.#db
      .prepare('INSERT INTO events (at, actor, type, object_id, payload) VALUES (?, ?, ?, ?, ?)')
      .run(event.at, event.actor, event.type, objectId, JSON.stringify(event));
    return { ...event, seq: Number(result.lastInsertRowid) };
  }
}

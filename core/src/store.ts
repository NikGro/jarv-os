import { DatabaseSync } from 'node:sqlite';
import {
  Action,
  createId,
  diff,
  parseObjectData,
  pointer,
  type Actor,
  type JarvEvent,
  type JarvObject,
  type NewEvent,
  type ObjectKind,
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

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    type TEXT NOT NULL,
    object_id TEXT NOT NULL,
    payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS objects (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    rev INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    data TEXT NOT NULL
  );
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
    this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.#db.exec(SCHEMA);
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

  /** Prüft und führt eine Aktion aus. Wirft `ActionError`, wenn sie ungültig ist. */
  dispatch(input: unknown, actor: Actor): DispatchResult {
    const parsed = Action.safeParse(input);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0]?.message ?? 'Ungültig');
    const action = parsed.data;
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = this.#apply(action, actor);
      this.#db.exec('COMMIT');
      for (const listener of this.#listeners) listener(result);
      return result;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Meldet jede erfolgreiche Änderung, egal ob von einem Client, dem Agenten oder dem System. */
  subscribe(listener: (result: DispatchResult) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  close(): void {
    this.#db.close();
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
        return this.#update(current, { ...current.data, ...action.changes }, at, actor);
      }
      case 'list.item.add': {
        const list = this.#requireList(action.listId);
        const items = [...list.data.items, { id: createId(), text: action.text, done: false }];
        return this.#update(list, { ...list.data, items }, at, actor);
      }
      case 'list.item.update': {
        const list = this.#requireList(action.listId);
        const items = list.data.items.map((item) =>
          item.id === action.itemId ? { ...item, ...action.changes } : item,
        );
        this.#requireItem(list, action.itemId);
        return this.#update(list, { ...list.data, items }, at, actor);
      }
      case 'list.item.remove': {
        const list = this.#requireList(action.listId);
        this.#requireItem(list, action.itemId);
        const items = list.data.items.filter((item) => item.id !== action.itemId);
        return this.#update(list, { ...list.data, items }, at, actor);
      }
      case 'list.item.removeDone': {
        const list = this.#requireList(action.listId);
        const items = list.data.items.filter((item) => !item.done);
        return this.#update(list, { ...list.data, items }, at, actor);
      }
      case 'object.delete': {
        const object = this.#require(action.id);
        // Ein Gespräch nimmt seine Nachrichten mit; das eine Event steht für beides.
        const dependents =
          object.kind === 'conversation'
            ? (
                this.#db
                  .prepare(
                    "SELECT id FROM objects WHERE kind = 'message' AND json_extract(data, '$.conversationId') = ?",
                  )
                  .all(object.id) as { id: string }[]
              ).map((row) => row.id)
            : [];
        const ids = [...dependents, object.id];
        const remove = this.#db.prepare('DELETE FROM objects WHERE id = ?');
        for (const id of ids) remove.run(id);
        const event = this.#log({ at, actor, type: 'object.deleted', id: object.id });
        return {
          event,
          id: object.id,
          ops: ids.map((id) => ({ op: 'remove' as const, path: pointer(id) })),
        };
      }
    }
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
    return { event, id: object.id, ops: diff(current, object, [object.id]) };
  }

  #requireList(id: string): JarvObject<'list'> {
    const object = this.#require(id);
    if (object.kind !== 'list') throw new ActionError(`Keine Liste: ${id}`);
    return object as JarvObject<'list'>;
  }

  #requireItem(list: JarvObject<'list'>, itemId: string): void {
    if (!list.data.items.some((item) => item.id === itemId)) {
      throw new ActionError(`Eintrag nicht gefunden: ${itemId}`);
    }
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

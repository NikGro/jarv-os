import { rmSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyPatch, type ObjectMap } from '@jarvos/schema';
import { ActionError, Store } from './store.js';

function createStore(): Store {
  return new Store(':memory:', () => new Date('2026-12-16T10:00:00Z'));
}

describe('Store', () => {
  it('prüft Cron-Ausdrücke beim Anlegen und Ändern eines Zeitplans', () => {
    const store = createStore();
    try {
      const create = (expression: string) =>
        store.dispatch(
          {
            type: 'object.create',
            kind: 'schedule',
            data: { title: 'Rückblick', repeat: { type: 'cron', expression }, run: 'true' },
          },
          'user',
        );
      expect(() => create('99 8 1 * *')).toThrow('Cron-Ausdruck');
      const { id } = create('15 8 1 * *');
      expect(() =>
        store.dispatch(
          {
            type: 'object.update',
            id,
            changes: { repeat: { type: 'cron', expression: '0 8 31 2 *' } },
          },
          'user',
        ),
      ).toThrow('Cron-Ausdruck');
      expect(store.get(id)?.data).toMatchObject({ repeat: { expression: '15 8 1 * *' } });
    } finally {
      store.close();
    }
  });

  it('durchsucht Nachrichten und Jobs im eigenen Gespräch und entfernt gelöschte Treffer', () => {
    const store = createStore();
    const conversation = (owner: string) =>
      store.dispatch(
        { type: 'object.create', kind: 'conversation', data: { owner, title: owner } },
        'user',
      ).id;
    const anna = conversation('anna');
    const ben = conversation('ben');
    const write = (conversationId: string, text: string, status = 'done') =>
      store.dispatch(
        {
          type: 'object.create',
          kind: 'message',
          data: { conversationId, role: 'agent', text, status },
        },
        'agent',
      ).id;
    const visible = write(anna, 'Die Rechnung liegt im Ordner.');
    const streaming = write(anna, 'Eine zweite Rechnung.', 'streaming');
    write(ben, 'Geheime Rechnung.');
    const job = store.dispatch(
      {
        type: 'object.create',
        kind: 'job',
        data: { conversationId: anna, type: 'process', title: 'Rechnung ablegen', detail: 'Test' },
      },
      'system',
    ).id;
    expect(
      store
        .searchHistory('rechnung', 'anna')
        .map(({ id }) => id)
        .sort(),
    ).toEqual([job, visible].sort());
    store.dispatch({ type: 'object.update', id: streaming, changes: { status: 'done' } }, 'agent');
    expect(store.searchHistory('zweite Rechnung', 'anna')[0]?.id).toBe(streaming);
    store.dispatch({ type: 'object.delete', id: anna }, 'user');
    expect(store.searchHistory('rechnung', 'anna')).toEqual([]);
    expect(store.searchHistory('rechnung', 'ben')).toHaveLength(1);
    store.close();
  });

  it('ergänzt beim Laden Standardwerte neuer Felder in älteren Objekten', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'jarvos.db');
    new Store(path).dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'Alt' } },
      'user',
    );
    // So hätte eine ältere Version den Datensatz geschrieben: ohne die späteren Felder
    const db = new DatabaseSync(path);
    db.exec(`UPDATE objects SET data = '{"title":"Alt"}'`);
    db.close();
    const [task] = Object.values(new Store(path).objects);
    expect(task?.data).toEqual({
      title: 'Alt',
      done: false,
      notes: '',
      mode: 'together',
      owner: null,
    });
  });

  it('legt Objekte an, schreibt das Event-Log und liefert einen passenden Patch', () => {
    const store = createStore();
    const { id, ops, event } = store.dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'Zählerstand melden' } },
      'user',
    );
    expect(event).toMatchObject({ seq: 1, type: 'object.created', actor: 'user' });
    expect(store.get(id)?.data).toMatchObject({ title: 'Zählerstand melden', done: false });
    expect(applyPatch<ObjectMap>({}, ops)).toEqual(store.objects);
  });

  it('erzeugt bei Änderungen minimale Patches und erhöht die Revision', () => {
    const store = createStore();
    const { id } = store.dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'A' } },
      'user',
    );
    const before = store.objects;
    const { ops } = store.dispatch({ type: 'object.update', id, changes: { done: true } }, 'agent');
    expect(ops).toContainEqual({ op: 'replace', path: `/${id}/data/done`, value: true });
    expect(applyPatch(before, ops)).toEqual(store.objects);
    expect(store.get(id)?.rev).toBe(2);
  });

  it('erkennt Konflikte über die Revision', () => {
    const store = createStore();
    const { id } = store.dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'A' } },
      'user',
    );
    expect(() =>
      store.dispatch({ type: 'object.update', id, changes: { done: true }, rev: 5 }, 'user'),
    ).toThrow(ActionError);
  });

  it('lehnt ungültige Daten ab und ändert dann nichts', () => {
    const store = createStore();
    expect(() =>
      store.dispatch({ type: 'object.create', kind: 'task', data: { title: '' } }, 'user'),
    ).toThrow(ActionError);
    expect(store.seq).toBe(0);
    expect(store.objects).toEqual({});
  });

  it('löscht Objekte und hält alles im Event-Log fest', () => {
    const store = createStore();
    const { id } = store.dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'Steuer' } },
      'user',
    );
    store.dispatch({ type: 'object.delete', id }, 'user');
    expect(store.get(id)).toBeUndefined();
    expect(store.eventsSince(0).map((e) => e.type)).toEqual(['object.created', 'object.deleted']);
  });

  it('entfernt beim Öffnen Objekte von Arten, die es nicht mehr gibt', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'jarvos-store-')), 'jarvos.db');
    const old = new DatabaseSync(path);
    new Store(path).close();
    old
      .prepare(
        "INSERT INTO objects VALUES ('alt', 'list', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '{}')",
      )
      .run();
    old.close();
    expect(new Store(path).objects).toEqual({});
  });

  it('löscht mit einem Gespräch auch dessen Nachrichten, und nur diese', () => {
    const store = createStore();
    const create = (kind: 'conversation' | 'message', data: unknown) =>
      store.dispatch({ type: 'object.create', kind, data }, 'user').id;
    const first = create('conversation', {});
    const second = create('conversation', {});
    const gone = create('message', { conversationId: first, role: 'user', text: 'a' });
    const kept = create('message', { conversationId: second, role: 'user', text: 'b' });
    let objects: ObjectMap = store.objects;
    const { ops } = store.dispatch({ type: 'object.delete', id: first }, 'user');
    objects = applyPatch(objects, ops);
    expect(Object.keys(objects).sort()).toEqual([second, kept].sort());
    expect(store.get(gone)).toBeUndefined();
  });
});

it('behält bei laufenden Antworten nur den jüngsten Zwischenstand', () => {
  const store = new Store(':memory:');
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { owner: 'test' } },
    'system',
  ).id;
  const { id } = store.dispatch(
    {
      type: 'object.create',
      kind: 'message',
      data: { conversationId, role: 'agent', text: '', status: 'streaming' },
    },
    'agent',
  );
  for (let i = 1; i <= 200; i++)
    store.dispatch({ type: 'object.update', id, changes: { text: 'A'.repeat(50 * i) } }, 'agent');
  expect(store.eventsSince(0)).toHaveLength(3);
  expect(store.messages(conversationId)[0]?.data.text).toHaveLength(10000);
  store.dispatch({ type: 'object.update', id, changes: { status: 'done' } }, 'agent');
  expect(store.eventsSince(0)).toHaveLength(3);
  store.close();
});

it('liest ein Gespräch nach Neustart auch bei großen fremden Verläufen gezielt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarv-scale-'));
  const path = join(dir, 'scale.db');
  let store = new Store(path);
  try {
    const chat = store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { title: 'Test' } },
      'system',
    ).id;
    store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: { conversationId: chat, role: 'user', text: 'Hallo' },
      },
      'user',
    );
    store.close();
    const db = new DatabaseSync(path);
    const seed = db.prepare("SELECT id FROM objects WHERE kind='message'").get() as { id: string };
    const fixture = db.prepare(
      "INSERT INTO objects SELECT 'sample-'||?,kind,rev,created_at,updated_at,json_set(data,'$.conversationId','other','$.text',?) FROM objects WHERE id=?",
    );
    let count = 0;
    for (const size of [2000, 20000]) {
      db.exec('BEGIN');
      while (count < size) fixture.run(++count, 'x'.repeat(1000), seed.id);
      db.exec('COMMIT');
      const start = performance.now();
      store = new Store(path);
      const opened = performance.now();
      for (let i = 0; i < 10; i++)
        expect(store.messages(chat).map((m) => m.data.text)).toEqual(['Hallo']);
      console.info({
        size,
        startMs: opened - start,
        readMs: (performance.now() - opened) / 10,
        heap: process.memoryUsage().heapUsed,
      });
      store.close();
    }
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60000);

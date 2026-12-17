import { mkdtempSync } from 'node:fs';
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
      due: null,
      assignee: 'user',
      notes: '',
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
      { type: 'object.create', kind: 'list', data: { title: 'Einkauf' } },
      'user',
    );
    store.dispatch({ type: 'object.delete', id }, 'user');
    expect(store.get(id)).toBeUndefined();
    expect(store.eventsSince(0).map((e) => e.type)).toEqual(['object.created', 'object.deleted']);
  });

  it('führt gleichzeitige Änderungen an Listeneinträgen ohne Konflikt zusammen', () => {
    const store = createStore();
    const { id: listId } = store.dispatch(
      { type: 'object.create', kind: 'list', data: { title: 'Einkauf' } },
      'user',
    );
    store.dispatch({ type: 'list.item.add', listId, text: 'Milch' }, 'user');
    store.dispatch({ type: 'list.item.add', listId, text: 'Brot' }, 'agent');
    const [milk] = (store.get(listId)?.data as { items: { id: string }[] }).items;
    store.dispatch(
      { type: 'list.item.update', listId, itemId: milk?.id ?? '', changes: { done: true } },
      'user',
    );
    expect(store.get(listId)?.data).toMatchObject({
      items: [
        { text: 'Milch', done: true },
        { text: 'Brot', done: false },
      ],
    });
    expect(() =>
      store.dispatch({ type: 'list.item.remove', listId, itemId: 'fehlt' }, 'user'),
    ).toThrow(ActionError);
  });

  it('räumt erledigte Listeneinträge auf einmal ab', () => {
    const store = createStore();
    const { id: listId } = store.dispatch(
      { type: 'object.create', kind: 'list', data: { title: 'Einkauf' } },
      'user',
    );
    store.dispatch({ type: 'list.item.add', listId, text: 'Milch' }, 'user');
    store.dispatch({ type: 'list.item.add', listId, text: 'Brot' }, 'user');
    const [milk] = (store.get(listId)?.data as { items: { id: string }[] }).items;
    store.dispatch(
      { type: 'list.item.update', listId, itemId: milk?.id ?? '', changes: { done: true } },
      'user',
    );
    store.dispatch({ type: 'list.item.removeDone', listId }, 'user');
    expect(store.get(listId)?.data).toMatchObject({ items: [{ text: 'Brot' }] });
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

import { describe, expect, it } from 'vitest';
import { Action, parseObjectData } from './index.js';

describe('parseObjectData', () => {
  it('ergänzt Standardwerte einer Aufgabe', () => {
    expect(parseObjectData('task', { title: '  Zählerstand melden ' })).toEqual({
      title: 'Zählerstand melden',
      done: false,
      due: null,
      assignee: 'user',
      notes: '',
    });
  });

  it('lehnt ungültige Farben des Wesens ab', () => {
    expect(() => parseObjectData('creature', { name: 'Nova', color: 'orange' })).toThrow();
  });
});

describe('Action', () => {
  it('akzeptiert nur bekannte Objektarten', () => {
    expect(Action.safeParse({ type: 'object.create', kind: 'task', data: {} }).success).toBe(true);
    expect(Action.safeParse({ type: 'object.create', kind: 'robot', data: {} }).success).toBe(
      false,
    );
  });
});

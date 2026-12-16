import { describe, expect, it } from 'vitest';
import { Action, parseObjectData, toggleAccessory } from './index.js';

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

  it('gibt dem Wesen ein Standard-Aussehen und erlaubt ein Accessoire pro Stelle', () => {
    expect(parseObjectData('creature', { name: 'Nova', color: '#f2780c' })).toEqual({
      name: 'Nova',
      color: '#f2780c',
      shape: 'round',
      ears: 'pointed',
      eyes: 'shiny',
      glasses: 'none',
      texture: 'fluffy',
      accessories: [],
    });
    const base = { name: 'Nova', color: '#f2780c' };
    expect(() =>
      parseObjectData('creature', { ...base, accessories: ['beanie', 'bow', 'scarf'] }),
    ).not.toThrow();
    expect(() =>
      parseObjectData('creature', { ...base, accessories: ['beanie', 'crown'] }),
    ).toThrow();
  });

  it('lehnt ungültige Farben des Wesens ab', () => {
    expect(() => parseObjectData('creature', { name: 'Nova', color: 'orange' })).toThrow();
  });
});

describe('toggleAccessory', () => {
  it('legt an, legt ab und tauscht an derselben Stelle', () => {
    expect(toggleAccessory([], 'beanie')).toEqual(['beanie']);
    expect(toggleAccessory(['beanie', 'scarf'], 'beanie')).toEqual(['scarf']);
    expect(toggleAccessory(['beanie', 'scarf'], 'crown')).toEqual(['scarf', 'crown']);
    expect(toggleAccessory(['bow'], 'bowtie')).toEqual(['bow', 'bowtie']);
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

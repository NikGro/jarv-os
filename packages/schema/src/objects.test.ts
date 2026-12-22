import { describe, expect, it } from 'vitest';
import { Action, parseObjectData, toggleAccessory } from './index.js';

describe('parseObjectData', () => {
  it('ergänzt Standardwerte einer Aufgabe', () => {
    expect(parseObjectData('task', { title: '  Zählerstand melden ' })).toEqual({
      title: 'Zählerstand melden',
      status: 'open',
      notes: '',
    });
  });

  it('übernimmt alte erledigte und wartende Aufgaben in die neuen Status', () => {
    const data = (legacy: object) => parseObjectData('task', { title: 'Alt', ...legacy });
    expect(data({ done: true, mode: 'waiting' })).toMatchObject({ status: 'closed' });
    expect(data({ done: false, mode: 'waiting' })).toMatchObject({ status: 'paused' });
    expect(data({ done: false, mode: 'background' })).toMatchObject({ status: 'open' });
  });

  it('gibt dem Wesen ein Standard-Aussehen und eine Stimme und erlaubt genau ein optionales Accessoire', () => {
    const base = { name: 'Nova', color: '#f2780c' };
    expect(parseObjectData('creature', base)).toEqual({
      ...base,
      shape: 'round',
      eyes: 'bean',
      glasses: 'none',
      texture: 'fluffy',
      accessories: [],
      voice: 'warm',
    });
    const parse = (accessories: string[]) =>
      parseObjectData('creature', { ...base, accessories }).accessories;
    expect(parse(['beanie', 'bow', 'scarf', 'blush'])).toEqual(['beanie']);
    // Auch bei älteren Kombinationen bleibt das erste Extra erhalten.
    expect(parse(['beanie', 'crown'])).toEqual(['beanie']);
    expect(
      parseObjectData('creature', { ...base, glassesColor: '#abcdef', accessoryColor: 'red' }),
    ).toMatchObject({ glassesColor: '#abcdef', accessoryColor: undefined });
  });

  it('ersetzt unbekannte Werte älterer Versionen durch den Standard', () => {
    const old = { name: 'Nova', color: '#f2780c', shape: 'tall', ears: 'long', eyes: 'shiny' };
    expect(parseObjectData('creature', old)).toMatchObject({ shape: 'round', eyes: 'bean' });
    expect(parseObjectData('creature', old)).not.toHaveProperty('ears');
  });

  it('liest Wächter-Jobs älterer Versionen unter dem neuen Namen', () => {
    const job = {
      conversationId: 'c1',
      type: 'watcher',
      title: 'Prüfung',
      detail: '',
      watcher: 'ways',
    };
    expect(parseObjectData('job', job).watcher).toBe('sync');
    expect(parseObjectData('job', { ...job, watcher: 'heartbeat' }).watcher).toBe('tasks');
  });

  it('lehnt ungültige Farben des Wesens ab', () => {
    expect(() => parseObjectData('creature', { name: 'Nova', color: 'orange' })).toThrow();
  });
});

describe('toggleAccessory', () => {
  it('legt an, legt ab und ersetzt auch an anderer Stelle', () => {
    expect(toggleAccessory([], 'beanie')).toEqual(['beanie']);
    expect(toggleAccessory(['beanie', 'scarf'], 'beanie')).toEqual([]);
    expect(toggleAccessory(['beanie', 'scarf'], 'crown')).toEqual(['crown']);
    expect(toggleAccessory(['bow'], 'bowtie')).toEqual(['bowtie']);
    expect(toggleAccessory(['headphones'], 'halo')).toEqual(['halo']);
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

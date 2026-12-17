import { describe, expect, it } from 'vitest';
import { applyPatch, diff } from './patch.js';
import { parsePointer, pointer } from './sync.js';

describe('pointer', () => {
  it('escapet und liest Sonderzeichen zurück', () => {
    const path = pointer('a/b', 'c~d');
    expect(path).toBe('/a~1b/c~0d');
    expect(parsePointer(path)).toEqual(['a/b', 'c~d']);
  });
});

describe('diff und applyPatch', () => {
  const cases: [string, unknown, unknown][] = [
    ['Feld ändern', { a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } }],
    ['Feld hinzufügen und entfernen', { a: 1 }, { b: 2 }],
    ['Liste ersetzen', { items: [1, 2] }, { items: [1, 2, 3] }],
    ['verschachtelt', { x: { y: { z: 'a' } } }, { x: { y: { z: 'b', w: null } } }],
  ];

  it.each(cases)('%s', (_name, before, after) => {
    const ops = diff(before, after);
    expect(applyPatch(before, ops)).toEqual(after);
  });

  it('erzeugt keine Operationen ohne Änderung', () => {
    expect(diff({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toEqual([]);
  });

  it('verändert den Ausgangszustand nicht', () => {
    const before = { a: { b: 1 } };
    applyPatch(before, [{ op: 'replace', path: '/a/b', value: 2 }]);
    expect(before).toEqual({ a: { b: 1 } });
  });

  it('entfernt Elemente aus Arrays', () => {
    expect(applyPatch({ l: [1, 2, 3] }, [{ op: 'remove', path: '/l/1' }])).toEqual({ l: [1, 3] });
  });
});

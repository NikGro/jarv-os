import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Knowledge, LimitError } from './knowledge.js';

function createKnowledge(): { knowledge: Knowledge; dir: string } {
  const dir = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'wissen');
  return { knowledge: new Knowledge(dir), dir };
}

describe('Knowledge', () => {
  it('legt den Charakter mit Standardtext an; Nutzerwissen ist anfangs leer', () => {
    const { knowledge } = createKnowledge();
    expect(knowledge.read('character')).not.toBe('');
    expect(knowledge.read('user', 'anna')).toBe('');
  });

  it('speichert Nutzerwissen je Person und meldet die Auslastung', () => {
    const { knowledge } = createKnowledge();
    knowledge.write('user', '  Vegetarierin.  ', 'anna');
    knowledge.write('user', 'Mag Jazz.', 'ben');
    expect(knowledge.read('user', 'anna')).toBe('Vegetarierin.');
    expect(knowledge.read('user', 'ben')).toBe('Mag Jazz.');
    expect(knowledge.usage('user', 'anna')).toEqual({ used: 13, limit: 3000 });
    knowledge.forget('anna');
    expect(knowledge.read('user', 'anna')).toBe('');
  });

  it('hält Regeln je Person getrennt vom Nutzerwissen und vergisst beides', () => {
    const { knowledge } = createKnowledge();
    knowledge.write('user', 'Mag Jazz.', 'anna');
    knowledge.write('rules', 'Mails der Bank nicht melden.', 'anna');
    expect(knowledge.read('rules', 'anna')).toBe('Mails der Bank nicht melden.');
    expect(knowledge.read('rules', 'ben')).toBe('');
    expect(knowledge.usage('rules', 'anna').limit).toBe(2000);
    knowledge.forget('anna');
    expect(knowledge.read('user', 'anna')).toBe('');
    expect(knowledge.read('rules', 'anna')).toBe('');
  });

  it('hat ohne Person kein Nutzerwissen', () => {
    const { knowledge } = createKnowledge();
    expect(knowledge.read('user')).toBe('');
    expect(() => {
      knowledge.write('user', 'x');
    }).toThrow(LimitError);
    expect(() => {
      knowledge.write('user', 'x', '../charakter');
    }).toThrow(LimitError);
  });

  it('lehnt Inhalte über dem Limit ab, statt sie zu kürzen', () => {
    const { knowledge } = createKnowledge();
    knowledge.write('user', 'alt', 'anna');
    expect(() => {
      knowledge.write('user', 'x'.repeat(3001), 'anna');
    }).toThrow(LimitError);
    expect(knowledge.read('user', 'anna')).toBe('alt');
  });

  it('übernimmt Nutzerwissen aus der Zeit vor den Konten', () => {
    const { knowledge, dir } = createKnowledge();
    writeFileSync(join(dir, 'nutzer.md'), 'Wohnt in Kiel.');
    knowledge.adoptLegacy('anna');
    expect(knowledge.read('user', 'anna')).toBe('Wohnt in Kiel.');
  });

  it('bearbeitet genau einen Eintrag und erhält den Rest', () => {
    const { knowledge } = createKnowledge();
    knowledge.edit('memory', 'Erster Eintrag', undefined, 'anna');
    knowledge.edit('memory', 'Zweiter Eintrag', undefined, 'anna');
    knowledge.edit('memory', 'Neu', 'Erster Eintrag', 'anna');
    expect(knowledge.read('memory', 'ben')).toBe('Neu\n\nZweiter Eintrag');
    knowledge.edit('memory', '', 'Zweiter Eintrag', 'anna');
    expect(knowledge.usage('memory')).toEqual({ used: 3, limit: 2500 });
    expect(() => {
      knowledge.edit('memory', 'x'.repeat(2501), 'Neu', 'anna');
    }).toThrow(LimitError);
    expect(knowledge.read('memory')).toBe('Neu');
  });

  it('übernimmt alte Regeln in einzelne Entscheidungen, behält Kategorien bei und blendet abgelaufene aus', () => {
    const { knowledge, dir } = createKnowledge();
    knowledge.write('rules', 'Mails der Bank ignorieren.', 'anna');
    const legacy = knowledge.decisions('anna')[0];
    expect(legacy?.text).toBe('Mails der Bank ignorieren.');
    const until = new Date(Date.now() + 180_000).toISOString();
    knowledge.addDecision('anna', { category: 'allgemein', text: 'Projekt pausieren.', until });
    const restart = new Knowledge(dir);
    expect(restart.decisions('ben')).toEqual([]);
    expect(restart.decisions('anna').map(({ category }) => category)).toEqual([
      'Allgemein',
      'Allgemein',
    ]);
    expect(restart.decisions('anna', Date.parse(until)).map(({ text }) => text)).toEqual([
      'Mails der Bank ignorieren.',
    ]);
    restart.deleteDecision('anna', legacy?.id ?? '');
    expect(restart.read('rules', 'anna')).toBe('Projekt pausieren.');
  });
});
it('verdichtet bei Platzmangel und überschreibt keine parallelen Änderungen', async () => {
  const { knowledge } = createKnowledge();
  knowledge.write('memory', 'a'.repeat(2499));
  await knowledge.editWithinLimit('memory', 'Neu', undefined, null, (_text, limit) =>
    Promise.resolve('Verdichtet ' + String(limit)),
  );
  expect(knowledge.read('memory')).toBe('Verdichtet 2500');
  await expect(
    knowledge.editWithinLimit('memory', 'b'.repeat(2500), undefined, null, () => {
      knowledge.write('memory', 'Neuer Stand');
      return Promise.resolve('veraltet');
    }),
  ).rejects.toThrow('Inzwischen');
  expect(knowledge.read('memory')).toBe('Neuer Stand');
});

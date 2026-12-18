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
});

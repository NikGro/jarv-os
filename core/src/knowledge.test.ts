import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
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
    expect(knowledge.read('user')).toBe('');
  });

  it('speichert Nutzerwissen und meldet die Auslastung', () => {
    const { knowledge } = createKnowledge();
    knowledge.write('user', '  Vegetarierin.  ');
    expect(knowledge.read('user')).toBe('Vegetarierin.');
    expect(knowledge.usage('user')).toEqual({ used: 13, limit: 3000 });
  });

  it('lehnt Inhalte über dem Limit ab, statt sie zu kürzen', () => {
    const { knowledge } = createKnowledge();
    knowledge.write('user', 'alt');
    expect(() => {
      knowledge.write('user', 'x'.repeat(3001));
    }).toThrow(LimitError);
    expect(knowledge.read('user')).toBe('alt');
  });

  it('übernimmt Nutzerwissen, Regeln und Profil einer früheren Version', () => {
    const { knowledge, dir } = createKnowledge();
    for (const name of ['nutzer', 'regeln']) mkdirSync(join(dir, name));
    writeFileSync(join(dir, 'nutzer', 'anna-id.md'), 'Wohnt in Kiel.');
    writeFileSync(join(dir, 'regeln', 'anna-id.md'), 'Mails der Bank ignorieren.\nKeine Werbung.');
    knowledge.adopt({
      id: 'anna-id',
      profile: { firstName: 'Anna', birthday: '1990-04-12', home: { label: 'Kiel' } },
    });
    expect(knowledge.read('user')).toBe('Name: Anna\nGeburtstag: 1990-04-12\n\nWohnt in Kiel.');
    expect(knowledge.rules()).toBe('Mails der Bank ignorieren.\nKeine Werbung.');
    expect(readdirSync(dir).sort()).toEqual(['charakter.md', 'entscheidungen.json', 'nutzer.md']);
  });

  it('bearbeitet genau einen Eintrag und erhält den Rest', () => {
    const { knowledge } = createKnowledge();
    knowledge.edit('memory', 'Erster Eintrag', undefined);
    knowledge.edit('memory', 'Zweiter Eintrag', undefined);
    knowledge.edit('memory', 'Neu', 'Erster Eintrag');
    expect(knowledge.read('memory')).toBe('Neu\n\nZweiter Eintrag');
    knowledge.edit('memory', '', 'Zweiter Eintrag');
    expect(knowledge.usage('memory')).toEqual({ used: 3, limit: 2500 });
    expect(() => {
      knowledge.edit('memory', 'x'.repeat(2501), 'Neu');
    }).toThrow(LimitError);
    expect(knowledge.read('memory')).toBe('Neu');
  });

  it('behält Kategorien von Entscheidungen bei und blendet abgelaufene aus', () => {
    const { knowledge, dir } = createKnowledge();
    knowledge.addDecision({ category: 'Allgemein', text: 'Keine Bankmails.', until: null });
    const until = new Date(Date.now() + 180_000).toISOString();
    knowledge.addDecision({ category: 'allgemein', text: 'Projekt pausieren.', until });
    const restart = new Knowledge(dir);
    const [first] = restart.decisions();
    expect(restart.decisions().map(({ category }) => category)).toEqual(['Allgemein', 'Allgemein']);
    expect(restart.decisions(Date.parse(until)).map(({ text }) => text)).toEqual([
      'Keine Bankmails.',
    ]);
    restart.deleteDecision(first?.id ?? '');
    expect(restart.rules()).toBe('Projekt pausieren.');
  });
});
it('verdichtet bei Platzmangel und überschreibt keine parallelen Änderungen', async () => {
  const { knowledge } = createKnowledge();
  knowledge.write('memory', 'a'.repeat(2499));
  await knowledge.editWithinLimit('memory', 'Neu', undefined, (_text, limit) =>
    Promise.resolve('Verdichtet ' + String(limit)),
  );
  expect(knowledge.read('memory')).toBe('Verdichtet 2500');
  await expect(
    knowledge.editWithinLimit('memory', 'b'.repeat(2500), undefined, () => {
      knowledge.write('memory', 'Neuer Stand');
      return Promise.resolve('veraltet');
    }),
  ).rejects.toThrow('Inzwischen');
  expect(knowledge.read('memory')).toBe('Neuer Stand');
});

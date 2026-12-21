import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSkill, Skills, SkillsError } from './skills.js';

const fresh = () => {
  const root = mkdtempSync(join(tmpdir(), 'jarvos-skills-'));
  return { root, skills: new Skills(root) };
};

describe('Skills', () => {
  it('liest den Kopf einer SKILL.md, auch mehrzeilig und in Anführungszeichen', () => {
    expect(
      parseSkill(
        '---\nname: pdf\ndescription: "Mit \\"PDFs\\" arbeiten"\nlicense: MIT\n---\n\n# PDF\nText',
      ),
    ).toEqual({
      meta: { name: 'pdf', description: 'Mit "PDFs" arbeiten', license: 'MIT' },
      body: '# PDF\nText',
    });
    expect(
      parseSkill('---\ndescription: >\n  Erste Zeile\n  zweite Zeile\nname: x\n---\nInhalt').meta,
    ).toEqual({
      description: 'Erste Zeile zweite Zeile',
      name: 'x',
    });
    expect(parseSkill('Nur Text').body).toBe('Nur Text');
  });

  it('schreibt, listet, liest und löscht Skills', () => {
    const { skills } = fresh();
    let changes = 0;
    skills.changes.subscribe(() => (changes += 1));
    skills.write(
      'zaehlerstand-melden',
      'Wenn der Zählerstand\n gemeldet werden soll.',
      '1. Ablesen\n2. Melden',
    );
    expect(skills.list()).toMatchObject([
      { name: 'zaehlerstand-melden', description: 'Wenn der Zählerstand gemeldet werden soll.' },
    ]);
    expect(skills.read('zaehlerstand-melden')).toMatchObject({
      body: '1. Ablesen\n2. Melden',
      files: [],
    });
    skills.delete('zaehlerstand-melden');
    expect(skills.list()).toEqual([]);
    expect(changes).toBe(2);
  });

  it('nimmt fremde Skills mit Zusatzdateien auf und bleibt in ihrem Ordner', () => {
    const { root, skills } = fresh();
    mkdirSync(join(root, 'pdf', 'scripts'), { recursive: true });
    writeFileSync(
      join(root, 'pdf', 'SKILL.md'),
      '---\nname: pdf\ndescription: PDFs füllen\n---\nSiehe scripts/fill.py',
    );
    writeFileSync(join(root, 'pdf', 'scripts', 'fill.py'), 'print(1)');
    mkdirSync(join(root, 'kaputt'));
    writeFileSync(join(root, 'kaputt', 'SKILL.md'), 'ohne Kopf');
    expect(skills.list().map((s) => s.name)).toEqual(['pdf']);
    const { files } = skills.read('pdf');
    expect(files).toEqual(['scripts/fill.py']);
    expect(skills.readFile('pdf', 'scripts/fill.py')).toBe('print(1)');
    const before = skills.attachmentFingerprints('pdf', files);
    writeFileSync(join(root, 'pdf', 'scripts', 'fill.py'), 'print(2)');
    expect(skills.attachmentFingerprints('pdf', files)).not.toEqual(before);
    expect(() => skills.readFile('pdf', '../kaputt/SKILL.md')).toThrow(SkillsError);
    expect(() => skills.read('../etc')).toThrow(SkillsError);
  });
});

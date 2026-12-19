import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeFetch } from './fake-fetch.js';
import { CatalogError, SkillCatalog } from './skill-catalog.js';
import { Skills, SkillsError } from './skills.js';

const SOURCE = { repo: 'beispiel/skills', branch: 'main', path: 'skills' };
const RAW = 'https://raw.githubusercontent.com/beispiel/skills/main/skills/';

const files: Record<string, string> = {
  'pdf/SKILL.md':
    '---\nname: pdf\ndescription: Work with PDF files.\nlicense: Apache-2.0\n---\n\n# PDF\n\nUse pdftotext.',
  'pdf/scripts/split.py': 'print("teilen")',
  'ohne-text/SKILL.md': '---\nname: ohne-text\n---\nKein Kopf.',
  'Falscher Name/SKILL.md': '---\ndescription: x\n---\n',
};

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'jarvos-skills-'));
  const skills = new Skills(root);
  const seen = fakeFetch(({ url }) => {
    if (url.startsWith('https://api.github.com/repos/beispiel/skills/git/trees/main'))
      return {
        body: {
          tree: [
            { path: 'skills', type: 'tree' },
            { path: 'README.md', type: 'blob', size: 10 },
            ...Object.entries(files).map(([path, text]) => ({
              path: `skills/${path}`,
              type: 'blob',
              size: text.length,
            })),
          ],
        },
      };
    const path = decodeURIComponent(url.slice(RAW.length));
    return url.startsWith(RAW) && path in files ? { body: files[path] } : undefined;
  });
  return { root, skills, seen, catalog: new SkillCatalog(skills, [SOURCE]) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Skill-Katalog', () => {
  it('liest die Übersicht aus Dateibaum und SKILL.md, nur gültige Skills', async () => {
    const { catalog, seen } = setup();
    expect(await catalog.list()).toEqual([
      {
        source: 'beispiel/skills',
        name: 'pdf',
        description: 'Work with PDF files.',
        license: 'Apache-2.0',
        state: 'available',
      },
    ]);
    expect(await catalog.read('beispiel/skills', 'pdf')).toBe('# PDF\n\nUse pdftotext.');
    // Die Übersicht wird gemerkt
    const count = seen.length;
    await catalog.list();
    expect(seen).toHaveLength(count);
  });

  it('übernimmt einen Skill mit allen Dateien und vermerkt die Quelle', async () => {
    const { catalog, skills, root } = setup();
    await catalog.adopt('beispiel/skills', 'pdf');
    expect(skills.read('pdf')).toMatchObject({
      description: 'Work with PDF files.',
      files: ['scripts/split.py'],
      source: 'beispiel/skills',
    });
    expect(readFileSync(join(root, 'pdf', 'SKILL.md'), 'utf8')).toBe(files['pdf/SKILL.md']);
    expect((await catalog.list())[0]?.state).toBe('adopted');

    // Erneut übernehmen aktualisiert
    await catalog.adopt('beispiel/skills', 'pdf');
    expect(existsSync(join(root, 'pdf', 'scripts', 'split.py'))).toBe(true);
  });

  it('überschreibt keinen eigenen Skill gleichen Namens', async () => {
    const { catalog, skills } = setup();
    skills.write('pdf', 'Mein eigener PDF-Skill.', 'Selbst geschrieben.');
    expect((await catalog.list())[0]?.state).toBe('taken');
    await expect(catalog.adopt('beispiel/skills', 'pdf')).rejects.toThrow(SkillsError);
    expect(skills.read('pdf').body).toBe('Selbst geschrieben.');
  });

  it('meldet Unbekanntes und Ausfälle verständlich', async () => {
    const { catalog } = setup();
    await expect(catalog.adopt('beispiel/skills', 'gibt-es-nicht')).rejects.toThrow(CatalogError);
    await expect(catalog.adopt('fremd/skills', 'pdf')).rejects.toThrow(CatalogError);
    fakeFetch(() => undefined);
    await expect(
      new SkillCatalog(new Skills(mkdtempSync(join(tmpdir(), 'x-'))), [SOURCE]).list(),
    ).rejects.toThrow(CatalogError);
  });
});

import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { moveNotebook } from './legacy-notebook.js';

describe('Früheres Notizbuch', () => {
  it('zieht ins Zuhause des Arbeitsplatzes und verschwindet erst danach', async () => {
    const from = join(mkdtempSync(join(tmpdir(), 'jarvos-notizbuch-')), 'notizbuch');
    mkdirSync(join(from, 'projekte'), { recursive: true });
    writeFileSync(join(from, 'index.md'), '# Inhalt');
    writeFileSync(join(from, 'projekte', 'umzug.md'), '# Umzug');

    await expect(
      moveNotebook(from, {
        write: () => Promise.reject(new Error('offline')),
      }),
    ).rejects.toThrow('offline');
    expect(existsSync(from)).toBe(true);

    const written = new Map<string, string>();
    const moved = await moveNotebook(from, {
      write: (path, content) => {
        written.set(path, content);
        return Promise.resolve();
      },
    });
    expect(moved).toBe(2);
    expect(Object.fromEntries(written)).toEqual({
      'notizbuch/index.md': '# Inhalt',
      'notizbuch/projekte/umzug.md': '# Umzug',
    });
    expect(existsSync(from)).toBe(false);
    expect(await moveNotebook(from, { write: () => Promise.resolve() })).toBe(0);
  });
});

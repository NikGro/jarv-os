import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { inspectHome } from './inventory.js';

it('erfasst nur sichtbare Dateien und folgt keinen Verknüpfungen', async () => {
  const root = await mkdtemp(join(tmpdir(), 'jarv-stock-'));
  try {
    const home = join(root, 'home');
    await mkdir(home);
    await mkdir(join(home, 'docs'));
    await mkdir(join(home, '.private'));
    await mkdir(join(home, 'node_modules'));
    await writeFile(join(root, 'outside.txt'), 'Außerhalb');
    await writeFile(join(home, 'docs', 'report.txt'), 'Inhalt');
    await writeFile(join(home, '.private', 'private.txt'), 'Privat');
    await writeFile(join(home, 'node_modules', 'module.js'), 'Modul');
    await symlink(root, join(home, 'link'));
    const snapshot = await inspectHome(home);
    expect(snapshot.files.map(({ path }) => path)).toEqual(['docs/report.txt']);
    expect(snapshot.truncated).toBe(false);
    expect(JSON.stringify(snapshot.files)).not.toContain('Inhalt');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

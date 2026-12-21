import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createInventoryReader } from './inventory.js';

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
    const snapshot = await createInventoryReader(home).read();
    if (!snapshot) throw new Error('Bestandsprüfung fehlt.');
    expect(snapshot.files.map(({ path }) => path)).toEqual(['docs/report.txt']);
    expect(snapshot.truncated).toBe(false);
    expect(JSON.stringify(snapshot.files)).not.toContain('Inhalt');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('prüft spätere Seiten auch hinter ignorierten Dateien und nimmt jedes Token nur einmal an', async () => {
  const home = await mkdtemp(join(tmpdir(), 'jarv-stock-'));
  const reader = createInventoryReader(home, 2);
  try {
    await mkdir(join(home, 'docs'));
    await writeFile(join(home, '.hidden'), 'Privat');
    await writeFile(join(home, 'docs', 'report.txt'), 'Bericht');
    await writeFile(join(home, 'minutes.txt'), 'Protokoll');
    const first = await reader.read();
    expect(first?.truncated).toBe(true);
    const cursor = first?.cursor;
    if (!cursor) throw new Error('Fortsetzung fehlt.');
    expect(await reader.read('unbekannt')).toBeNull();
    const second = await reader.read(cursor);
    expect(await reader.read(cursor)).toBeNull();
    const files = [...first.files, ...(second?.files ?? [])];
    if (second?.cursor) {
      const last = await reader.read(second.cursor);
      expect(last?.truncated).toBe(false);
      files.push(...(last?.files ?? []));
    }
    expect(files.map(({ path }) => path).sort()).toEqual(['docs/report.txt', 'minutes.txt']);
  } finally {
    await reader.close();
    await rm(home, { recursive: true, force: true });
  }
});
it('meldet bei kleinen Dateien Inhaltsänderungen statt neuer Zeitstempel', async () => {
  const root = await mkdtemp(join(tmpdir(), 'jarv-hash-'));
  const reader = createInventoryReader(root);
  try {
    const path = join(root, 'notes');
    const hash = async (content: string) => {
      await writeFile(path, content);
      return (await reader.read())?.files[0]?.fingerprint;
    };
    const first = await hash('111');
    expect(first).toBeTruthy();
    expect(await hash('111')).toBe(first);
    expect(await hash('222')).not.toBe(first);
  } finally {
    await reader.close();
    await rm(root, { recursive: true, force: true });
  }
});

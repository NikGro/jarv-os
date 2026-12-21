import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Access } from './access.js';

/** Recreate the persisted format of an earlier multi-account installation in a test directory. */
export async function legacyAccess(dir: string) {
  const other = join(dir, 'fixture');
  await new Access(other).setup('ben', 'passwort ben', { kind: 'browser', name: 'test' });
  const read = (root: string) =>
    JSON.parse(readFileSync(join(root, 'zugang.json'), 'utf8')) as {
      accounts: Array<{ id: string; role?: string }>;
    };
  const file = read(dir);
  const second = read(other).accounts[0];
  if (!second) throw new Error('Testkonto fehlt');
  file.accounts.push({ ...second, role: 'user' });
  writeFileSync(join(dir, 'zugang.json'), JSON.stringify(file));
  return new Access(dir);
}

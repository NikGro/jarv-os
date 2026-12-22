import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Access, type LegacyPerson } from './access.js';

/**
 * Schreibt den Zugang aus `dir` in den Aufbau mit mehreren Konten zurück: `anna` samt ihren
 * Sitzungen und, wenn gewünscht, `ben` ohne Verwaltungsrechte.
 */
export async function legacyAccess(
  dir: string,
  { ben = false, profile }: { ben?: boolean; profile?: LegacyPerson['profile'] } = {},
): Promise<Access> {
  const read = (root: string) =>
    JSON.parse(readFileSync(join(root, 'zugang.json'), 'utf8')) as {
      account: object;
      sessions: object[];
    };
  const { account, sessions } = read(dir);
  const accounts: object[] = [{ ...account, id: 'anna-id', role: 'admin', profile }];
  if (ben) {
    const other = join(dir, 'ben');
    await new Access(other).setup('ben', 'passwort ben', { kind: 'browser', name: 'Test' });
    accounts.unshift({ ...read(other).account, id: 'ben-id', role: 'user' });
  }
  writeFileSync(
    join(dir, 'zugang.json'),
    JSON.stringify({
      accounts,
      sessions: sessions.map((session) => ({ ...session, accountId: 'anna-id' })),
      invites: [{ hash: 'alt' }],
    }),
  );
  return new Access(dir);
}

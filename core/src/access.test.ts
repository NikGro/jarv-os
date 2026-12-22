import { legacyAccess } from './legacy-access.fixture.js';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Access, LEGACY_USERNAME, ThrottledError } from './access.js';
import { deviceName } from './auth.js';

const browser = { kind: 'browser', name: 'Firefox · Linux' } as const;

function setup() {
  const dir = join(mkdtempSync(join(tmpdir(), 'jarvos-zugang-')), 'geheim');
  let now = Date.parse('2026-01-01T00:00:00Z');
  const clock = {
    advance: (ms: number) => {
      now += ms;
    },
  };
  const open = () => new Access(dir, () => now);
  return { dir, clock, open, access: open() };
}

describe('Access', () => {
  it('speichert nur Hashes, nur für den Core lesbar', async () => {
    const { dir, access, open } = setup();
    expect(access.configured).toBe(false);
    const token = await access.setup('Anna', 'ein langes passwort', browser);
    expect(access.configured).toBe(true);
    const file = join(dir, 'zugang.json');
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain('ein langes passwort');
    expect(text).not.toContain(token);
    expect(statSync(file).mode & 0o077).toBe(0);
    expect(open().authenticate(token)).toMatchObject({ kind: 'browser' });
    expect(text).toContain('"anna"');
  });

  it('prüft Benutzername und Passwort und lässt sich nur einmal einrichten', async () => {
    const { access } = setup();
    await expect(access.setup('anna', 'kurz', browser)).rejects.toThrow('mindestens 8');
    await expect(access.setup('a b', 'lang genug', browser)).rejects.toThrow('Benutzername');
    await access.setup('anna', 'lang genug', browser);
    await expect(access.setup('ben', 'noch ein passwort', browser)).rejects.toThrow('schon');
  });

  it('legt bei gleichzeitiger Einrichtung genau ein Konto an', async () => {
    const { access } = setup();
    const attempts = await Promise.allSettled([
      access.setup('anna', 'passwort anna', browser),
      access.setup('ben', 'passwort ben', browser),
    ]);
    expect(attempts.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(access.configured).toBe(true);
  });

  it('übernimmt ein früheres Konto samt Sitzung und gibt sein Profil einmal ab', async () => {
    const { access: first, dir, open } = setup();
    const token = await first.setup('anna', 'passwort anna', browser);
    const access = await legacyAccess(dir, { profile: { firstName: 'Anna' } });
    expect(access.resetRequired).toBe(false);
    expect(open().authenticate(token)).toMatchObject({ kind: 'browser' });
    const taken: unknown[] = [];
    for (let i = 0; i < 2; i++) open().adopt((person) => taken.push(person));
    expect(taken).toEqual([{ id: 'anna-id', profile: { firstName: 'Anna' } }]);
    expect(await open().login('anna', 'passwort anna', browser, 'a')).toBeTruthy();
    const file = readFileSync(join(dir, 'zugang.json'), 'utf8');
    for (const old of ['invites', 'role', 'accountId', 'accounts', 'legacy'])
      expect(file).not.toContain(`"${old}"`);
  });

  it('gibt die alten Daten erneut ab, wenn die Übernahme scheitert', async () => {
    const { access: first, dir, open } = setup();
    await first.setup('anna', 'passwort anna', browser);
    const access = await legacyAccess(dir);
    expect(() => {
      access.adopt(() => {
        throw new Error('Abbruch');
      });
    }).toThrow('Abbruch');
    const ids: string[] = [];
    open().adopt(({ id }) => ids.push(id));
    expect(ids).toEqual(['anna-id']);
  });

  it('lässt nach mehreren Konten nur noch die Verwaltung für den Werksreset hinein', async () => {
    const { access: first, dir, open } = setup();
    const token = await first.setup('anna', 'passwort anna', browser);
    await legacyAccess(dir, { ben: true });
    const access = open();
    expect(access.resetRequired).toBe(true);
    expect(access.authenticate(token)).toBeDefined();
    await expect(access.login('ben', 'passwort ben', browser, 'a')).rejects.toThrow('stimmt nicht');
    const taken: unknown[] = [];
    access.adopt((person) => taken.push(person));
    expect(taken).toEqual([]);
  });

  it('beendet einzelne Sitzungen und beim Passwortwechsel alle anderen', async () => {
    const { access } = setup();
    const own = access.authenticate(await access.setup('anna', 'passwort anna', browser));
    const login = async () =>
      access.authenticate(await access.login('ANNA', 'passwort anna', browser, 'a'))?.id ?? '';
    if (!own) throw new Error('nicht angemeldet');
    const second = await login();
    const third = await login();
    access.revoke(second);
    expect(access.isActive(second)).toBe(false);
    expect(() => {
      access.revoke(second);
    }).toThrow('gibt es nicht');
    await access.changePassword('passwort anna', 'neu und lang', own.id);
    expect(access.isActive(third)).toBe(false);
    expect(access.sessions(own.id)).toMatchObject([{ id: own.id, current: true }]);
  });

  it('merkt sich das abgeschlossene Onboarding', async () => {
    const { access, open } = setup();
    await access.setup('anna', 'lang genug', browser);
    expect(access.current().onboarded).toBe(false);
    access.finishOnboarding();
    expect(open().current().onboarded).toBe(true);
  });

  it('übernimmt einen Zugang aus der Zeit vor den Konten', () => {
    const { dir } = setup();
    const at = '2026-01-01T00:00:00.000Z';
    writeFileSync(
      join(dir, 'zugang.json'),
      JSON.stringify({
        password: { salt: 'c2FsdA==', hash: 'aGFzaA==', N: 1024, r: 8, p: 1 },
        sessions: [
          {
            id: 's1',
            kind: 'browser',
            name: 'Firefox',
            tokenHash: 'x',
            createdAt: at,
            lastUsedAt: at,
          },
        ],
      }),
    );
    const access = new Access(dir, () => Date.parse(at));
    expect(access.configured).toBe(true);
    expect(readFileSync(join(dir, 'zugang.json'), 'utf8')).toContain(`"${LEGACY_USERNAME}"`);
    expect(access.sessions(null)).toHaveLength(1);
  });

  it('bremst wiederholte Fehlversuche je Adresse', async () => {
    const { access, clock } = setup();
    await access.setup('anna', 'lang genug', browser);
    for (let i = 0; i < 5; i++) {
      await expect(access.login('anna', 'falsch', browser, 'a')).rejects.toThrow('stimmt nicht');
    }
    await expect(access.login('anna', 'lang genug', browser, 'a')).rejects.toBeInstanceOf(
      ThrottledError,
    );
    expect(await access.login('anna', 'lang genug', browser, 'b')).toBeTruthy();
    clock.advance(1000);
    expect(await access.login('anna', 'lang genug', browser, 'a')).toBeTruthy();
  });

  it('lässt Sitzungen nach 90 Tagen ohne Nutzung verfallen', async () => {
    const { access, clock } = setup();
    const token = await access.setup('anna', 'lang genug', browser);
    clock.advance(89 * 24 * 3600 * 1000);
    expect(access.authenticate(token)).toBeDefined();
    clock.advance(89 * 24 * 3600 * 1000);
    expect(access.authenticate(token)).toBeDefined();
    clock.advance(91 * 24 * 3600 * 1000);
    expect(access.authenticate(token)).toBeUndefined();
    expect(access.sessions(null)).toEqual([]);
  });

  it('richtet sich bei einer kaputten Datei nicht neu ein', () => {
    const { dir } = setup();
    writeFileSync(join(dir, 'zugang.json'), '{kaputt');
    expect(() => new Access(dir)).toThrow();
  });

  it('benennt Geräte nach Browser und System', () => {
    expect(
      deviceName(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari · iPhone');
    expect(
      deviceName(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0',
      ),
    ).toBe('Edge · Windows');
    expect(deviceName(undefined)).toBe('Browser');
  });
});

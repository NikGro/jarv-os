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
    expect(access.people().map((p) => p.username)).toEqual(['anna']);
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
    expect(access.people()).toHaveLength(1);
  });

  it('meldet Personen mit ihrem eigenen Passwort an', async () => {
    const fixture = setup();
    const first = await fixture.access.setup('anna', 'passwort anna', browser);
    await legacyAccess(fixture.dir);
    const access = fixture.open();
    const anna = access.authenticate(first);
    if (!anna) throw new Error();
    expect(access.resetRequired).toBe(true);
    expect(access.canReset(anna.accountId)).toBe(true);
    await expect(access.login('ben', 'passwort anna', browser, 'a')).rejects.toThrow(
      'stimmt nicht',
    );
    await expect(access.login('niemand', 'passwort ben', browser, 'a')).rejects.toThrow(
      'stimmt nicht',
    );
    const ben = access.authenticate(await access.login('BEN', 'passwort ben', browser, 'a'));
    expect(ben?.accountId).not.toBe(anna.accountId);
    expect(access.people(anna.accountId).map((p) => [p.username, p.current])).toEqual([
      ['anna', true],
      ['ben', false],
    ]);
  });

  it('trennt Sitzungen und Passwörter je Konto', async () => {
    const fixture = setup();
    const token = await fixture.access.setup('anna', 'passwort anna', browser);
    await legacyAccess(fixture.dir);
    const access = fixture.open();
    const anna = access.authenticate(token);
    if (!anna) throw new Error();
    const ben = access.authenticate(await access.login('ben', 'passwort ben', browser, 'a'));
    if (!ben) throw new Error('nicht angemeldet');
    expect(access.sessions(anna.accountId, anna.id)).toHaveLength(1);
    expect(() => {
      access.revoke(ben.id, anna.accountId);
    }).toThrow('gibt es nicht');
    await access.changePassword(anna.accountId, 'passwort anna', 'neu und lang', anna.id);
    expect(access.isActive(ben.id)).toBe(true);
    expect(access.canReset(ben.accountId)).toBe(false);
  });

  it('holt den alten Löschauftrag bei einem Abbruch nach und behält das andere Konto', async () => {
    const { access, dir, open } = setup();
    const token = await access.setup('anna', 'passwort anna', browser);
    const path = join(dir, 'zugang.json');
    const data = JSON.parse(readFileSync(path, 'utf8')) as object;
    writeFileSync(path, JSON.stringify({ ...data, pendingRemoval: ['removed-id'] }));
    expect(() => {
      open().finishRemovals(() => {
        throw new Error('Abbruch');
      });
    }).toThrow('Abbruch');
    const cleaned: string[] = [];
    for (let i = 0; i < 2; i++)
      open().finishRemovals((id) => {
        cleaned.push(id);
      });
    expect(cleaned).toEqual(['removed-id']);
    expect(open().authenticate(token)).toBeDefined();
  });

  it('speichert keine Rollen und übernimmt keine früheren Einladungen', async () => {
    const { access, dir, open } = setup();
    await access.setup('anna', 'passwort anna', browser);
    const path = join(dir, 'zugang.json');
    const data = JSON.parse(readFileSync(path, 'utf8')) as { accounts: object[] };
    expect(data.accounts[0]).not.toHaveProperty('role');
    writeFileSync(path, JSON.stringify({ ...data, invites: [{ hash: 'old' }] }));
    await open().login('anna', 'passwort anna', browser, 'a');
    expect(JSON.parse(readFileSync(path, 'utf8'))).not.toHaveProperty('invites');
  });

  it('speichert das Profil', async () => {
    const { access, open } = setup();
    const anna = access.authenticate(await access.setup('anna', 'lang genug', browser));
    if (!anna) throw new Error('nicht angemeldet');
    access.updateProfile(anna.accountId, {
      firstName: 'Anna',
      lastName: 'Berg',
      birthday: '1990-04-12',
      home: { label: 'Kiel', lat: 54.32, lon: 10.13 },
    });
    expect(open().person(anna.accountId)?.profile).toMatchObject({ firstName: 'Anna' });
  });

  it('merkt sich das abgeschlossene Onboarding je Person', async () => {
    const { access, open } = setup();
    const anna = access.authenticate(await access.setup('anna', 'lang genug', browser));
    if (!anna) throw new Error('nicht angemeldet');
    expect(access.person(anna.accountId)?.onboarded).toBe(false);
    access.finishOnboarding(anna.accountId);
    expect(open().person(anna.accountId)?.onboarded).toBe(true);
  });

  it('übernimmt einen Zugang aus der Zeit vor den Konten', () => {
    const { dir } = setup();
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
            createdAt: '2026-01-01T00:00:00.000Z',
            lastUsedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    );
    const access = new Access(dir, () => Date.parse('2026-01-01T00:00:00Z'));
    const [person] = access.people();
    expect(person?.username).toBe(LEGACY_USERNAME);
    expect(access.sessions(person?.id ?? '', null)).toHaveLength(1);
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
    const accountId = access.authenticate(token)?.accountId ?? '';
    clock.advance(89 * 24 * 3600 * 1000);
    expect(access.authenticate(token)).toBeDefined();
    clock.advance(89 * 24 * 3600 * 1000);
    expect(access.authenticate(token)).toBeDefined();
    clock.advance(91 * 24 * 3600 * 1000);
    expect(access.authenticate(token)).toBeUndefined();
    expect(access.sessions(accountId, null)).toEqual([]);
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

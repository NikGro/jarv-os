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
    const { access } = setup();
    const first = await access.setup('anna', 'passwort anna', browser);
    const anna = access.authenticate(first);
    if (!anna) throw new Error('nicht angemeldet');
    await access.createAccount('ben', 'passwort ben', 'user', anna.accountId);
    await expect(access.createAccount('Ben', 'egal egal', 'user', anna.accountId)).rejects.toThrow(
      'gibt es schon',
    );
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
    const { access, open } = setup();
    const anna = access.authenticate(await access.setup('anna', 'passwort anna', browser));
    if (!anna) throw new Error('nicht angemeldet');
    const benId = (await access.createAccount('ben', 'passwort ben', 'user', anna.accountId)).id;
    const ben = access.authenticate(await access.login('ben', 'passwort ben', browser, 'a'));
    if (!ben) throw new Error('nicht angemeldet');
    expect(access.sessions(anna.accountId, anna.id)).toHaveLength(1);
    expect(() => {
      access.revoke(ben.id, anna.accountId);
    }).toThrow('gibt es nicht');
    await access.changePassword(anna.accountId, 'passwort anna', 'neu und lang', anna.id);
    expect(access.isActive(ben.id)).toBe(true);
    access.removeAccount(benId, anna.accountId);
    expect(() => {
      access.finishRemovals(() => {
        throw new Error('Abbruch');
      });
    }).toThrow('Abbruch');
    const cleaned: string[] = [];
    for (let i = 0; i < 2; i++)
      open().finishRemovals((id) => {
        cleaned.push(id);
      });
    expect(cleaned).toEqual([benId]);
    expect(access.isActive(ben.id)).toBe(false);
    expect(() => {
      access.removeAccount(anna.accountId, anna.accountId);
    }).toThrow('letzte Konto');
  });

  it('kennt Rollen: nur Administratoren verwalten, einer bleibt immer', async () => {
    const { access } = setup();
    const anna = access.authenticate(await access.setup('anna', 'passwort anna', browser));
    if (!anna) throw new Error('nicht angemeldet');
    const ben = await access.createAccount('ben', 'passwort ben', 'user', anna.accountId);
    expect(ben.role).toBe('user');
    expect(access.isAdmin(anna.accountId)).toBe(true);
    await expect(access.createAccount('cara', 'passwort cara', 'user', ben.id)).rejects.toThrow(
      'Administratoren',
    );
    expect(() => access.createInvite('user', ben.id)).toThrow('Administratoren');
    expect(() => access.setRole(anna.accountId, 'user', anna.accountId)).toThrow(
      'mindestens einen',
    );
    // Wer kein Administrator ist, darf nur das eigene Konto entfernen
    expect(() => {
      access.removeAccount(anna.accountId, ben.id);
    }).toThrow('Administratoren');
    access.setRole(ben.id, 'admin', anna.accountId);
    access.removeAccount(anna.accountId, anna.accountId);
    expect(access.people().map((p) => p.username)).toEqual(['ben']);
  });

  it('erneuert die Einladung am Gerät ab der Hälfte ihrer Zeit', () => {
    const { access, clock } = setup();
    const first = access.deviceInvite();
    clock.advance(7 * 60 * 1000);
    expect(access.deviceInvite().code).toBe(first.code);
    clock.advance(60 * 1000);
    expect(access.deviceInvite().code).not.toBe(first.code);
  });

  it('legt über Einladungslinks Konten an, jeden Link nur einmal', async () => {
    const { access } = setup();
    const anna = access.authenticate(await access.setup('anna', 'passwort anna', browser));
    if (!anna) throw new Error('nicht angemeldet');
    const invite = access.createInvite('user', anna.accountId);
    const token = await access.register(invite.code, 'ben', 'passwort ben', browser, 'a');
    expect(access.authenticate(token)).toBeDefined();
    await expect(
      access.register(invite.code, 'cara', 'passwort cara', browser, 'a'),
    ).rejects.toThrow('ungültig');
    const device = access.deviceInvite();
    expect(device.role).toBe('admin');
    expect(access.deviceInvite().code).toBe(device.code);
    await access.register(device.code, 'notfall', 'passwort notfall', browser, 'a');
    expect(access.people().find((p) => p.username === 'notfall')?.role).toBe('admin');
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

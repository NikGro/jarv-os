import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Access, ThrottledError } from './access.js';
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
    const token = await access.setup('ein langes passwort', browser);
    expect(access.configured).toBe(true);
    const file = join(dir, 'zugang.json');
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain('ein langes passwort');
    expect(text).not.toContain(token);
    expect(statSync(file).mode & 0o077).toBe(0);
    expect(open().authenticate(token)).toMatchObject({ kind: 'browser' });
  });

  it('verlangt eine Mindestlänge und lässt sich nur einmal einrichten', async () => {
    const { access } = setup();
    await expect(access.setup('kurz', browser)).rejects.toThrow('mindestens 8');
    await access.setup('lang genug', browser);
    await expect(access.setup('noch ein passwort', browser)).rejects.toThrow('schon');
  });

  it('bremst wiederholte Fehlversuche je Adresse', async () => {
    const { access, clock } = setup();
    await access.setup('lang genug', browser);
    for (let i = 0; i < 5; i++) {
      await expect(access.login('falsch', browser, 'a')).rejects.toThrow('stimmt nicht');
    }
    await expect(access.login('lang genug', browser, 'a')).rejects.toBeInstanceOf(ThrottledError);
    expect(await access.login('lang genug', browser, 'b')).toBeTruthy();
    clock.advance(1000);
    expect(await access.login('lang genug', browser, 'a')).toBeTruthy();
  });

  it('lässt Sitzungen nach 90 Tagen ohne Nutzung verfallen', async () => {
    const { access, clock } = setup();
    const token = await access.setup('lang genug', browser);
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

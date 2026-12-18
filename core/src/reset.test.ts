import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { requestReset, resetIfRequested } from './reset.js';

describe('Zurücksetzen', () => {
  it('löscht den Datenordner nur, wenn es vorgemerkt ist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvos-reset-'));
    mkdirSync(join(dir, 'geheim'));
    writeFileSync(join(dir, 'geheim', 'zugang.json'), '{}');
    writeFileSync(join(dir, 'jarvos.db'), '');
    expect(resetIfRequested(dir)).toBe(false);
    expect(existsSync(join(dir, 'jarvos.db'))).toBe(true);
    requestReset(dir);
    expect(resetIfRequested(dir)).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
  });
});

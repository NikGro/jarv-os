import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClaudeAccount, TOKEN_ENV, type Verdict } from './account.js';

const token = 'sk-ant-oat01-abcdefghijklmnopqrstuvwxyz';

function setup(verdict: Verdict = 'ok', env: NodeJS.ProcessEnv = {}) {
  const dir = join(mkdtempSync(join(tmpdir(), 'jarvos-konto-')), 'geheim');
  const account = new ClaudeAccount(dir, () => Promise.resolve(verdict), env);
  return { dir, account };
}

describe('ClaudeAccount', () => {
  it('speichert ein funktionierendes Token nur für den Core lesbar', async () => {
    const { dir, account } = setup();
    expect(account.status()).toEqual({ state: 'missing', source: null, lastOkAt: null });
    const status = await account.connect(token);
    expect(status.state).toBe('working');
    expect(status.lastOkAt).not.toBeNull();
    expect(account.token()).toBe(token);
    const file = join(dir, 'claude-token');
    expect(readFileSync(file, 'utf8')).toBe(token);
    expect(statSync(file).mode & 0o077).toBe(0);
  });

  it('speichert nichts, wenn Claude das Token ablehnt oder nicht erreichbar ist', async () => {
    for (const [verdict, message] of [
      ['rejected', 'abgelehnt'],
      ['unreachable', 'nicht erreichbar'],
    ] as const) {
      const { account } = setup(verdict);
      await expect(account.connect(token)).rejects.toThrow(message);
      expect(account.status().state).toBe('missing');
    }
  });

  it('nimmt die Umgebungsvariable, bis ein Token eingegeben wird', async () => {
    const { account } = setup('ok', { [TOKEN_ENV]: 'sk-ant-aus-der-umgebung' });
    expect(account.status()).toMatchObject({ state: 'unchecked', source: 'env' });
    expect(account.token()).toBe('sk-ant-aus-der-umgebung');
    await account.connect(token);
    expect(account.token()).toBe(token);
    expect(account.disconnect()).toMatchObject({ state: 'unchecked', source: 'env' });
  });

  it('übernimmt Erfolg und Ablehnung aus echten Läufen und meldet nur Wechsel', async () => {
    const { account } = setup();
    await account.connect(token);
    let changes = 0;
    account.changes.subscribe(() => changes++);
    account.report(true);
    expect(changes).toBe(0);
    account.report(false);
    expect(account.status().state).toBe('rejected');
    expect(changes).toBe(1);
  });

  it('markiert das Token als abgelehnt, wenn eine erneute Prüfung scheitert', async () => {
    const { account } = setup('rejected', { [TOKEN_ENV]: token });
    await expect(account.check()).rejects.toThrow('abgelehnt');
    expect(account.status().state).toBe('rejected');
  });
});

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClaudeAccount } from './account.js';
import { ClaudeLogin, setupTokenCommand } from './claude-login.js';

const TOKEN = `sk-ant-oat01-${'x'.repeat(30)}`;

/** Ahmt `claude setup-token` nach: Link als Hyperlink, dann Code lesen und Token ausgeben. */
const fakeClaude = `
const link = 'https://claude.ai/oauth/authorize?abc';
process.stdout.write('\\x1b]8;id=a;' + link + '\\x07' + link + '\\x1b]8;;\\x07\\n\\x1b[2GPaste\\x1b[8Gcode >');
// Wie Claude Code: Ein Enter im selben Stück wie der Text gilt als eingefügt und zählt nicht
let input = '';
process.stdin.on('data', (data) => {
  const text = String(data);
  if (text !== '\\r') {
    input += text.replaceAll('\\r', '');
    return;
  }
  if (input.trim() === 'gut#1') process.stdout.write('\\n\\x1b[2GToken:\\x1b[9G${TOKEN}\\n');
  else process.stdout.write("\\n\\x1b[38;5;211m✘\\x1b[4GOAuth error: That code wasn't accepted.\\x1b[39m\\n");
  input = '';
});
`;

function setup() {
  const account = new ClaudeAccount(
    mkdtempSync(join(tmpdir(), 'jarvos-')),
    (token) => Promise.resolve(token === TOKEN ? 'ok' : 'rejected'),
    {},
  );
  const login = new ClaudeLogin(account, () => ({
    file: process.execPath,
    args: ['-e', fakeClaude],
  }));
  return { account, login };
}

describe('ClaudeLogin', () => {
  it('reicht den Link weiter und verbindet das Token zum Code', async () => {
    const { account, login } = setup();
    expect(await login.start()).toBe('https://claude.ai/oauth/authorize?abc');
    expect(login.pending()).toBe('https://claude.ai/oauth/authorize?abc');
    const status = await login.finish('gut#1');
    expect(status).toMatchObject({ state: 'working', source: 'stored' });
    expect(account.token()).toBe(TOKEN);
    expect(login.pending()).toBeNull();
  });

  it('meldet einen abgelehnten Code mit dem Text von Claude', async () => {
    const { account, login } = setup();
    await login.start();
    await expect(login.finish('falsch')).rejects.toThrow("That code wasn't accepted.");
    expect(account.token()).toBeUndefined();
    await expect(login.finish('gut#1')).rejects.toThrow('abgelaufen');
  });

  it('startet Claude Code in einer Pseudo-Konsole', () => {
    const { file, args } = setupTokenCommand("/opt/it's/claude");
    expect(file).toBe('script');
    expect(args[1]).toContain(`exec '/opt/it'\\''s/claude' setup-token`);
  });
});

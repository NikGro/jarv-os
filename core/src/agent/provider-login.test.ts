import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it, vi, afterEach } from 'vitest';
import { ProviderLogin } from '@jarvos/schema';
import { Providers } from './api-provider.js';
import { ClaudeAccount } from '../account.js';
import { Meter } from '../consumption.js';
import { Store } from '../store.js';
import { backgroundModel, Codex } from './codex.js';
import { ProviderLogins } from './provider-login.js';

const google = ProviderLogin.parse({
  provider: 'gemini',
  origin: 'https://jarv.example',
  clientId: 'test.apps.googleusercontent.com',
  clientSecret: 'private-test-only',
  project: 'jarv-test',
  model: 'main',
  fast: 'review',
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('trennt Prüfungen, ausführende Helfer und das ChatGPT-Hauptmodell', () => {
  const list = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna'];
  expect(backgroundModel('main', list)).toBeUndefined();
  expect(backgroundModel('fast', list)).toBe('gpt-6-luna');
  expect(backgroundModel('worker', list)).toBe('gpt-6.2-sol');
  expect(backgroundModel('fast', list.slice(0, 2))).toBe('gpt-6.2-sol');
  expect(backgroundModel('fast', list.slice(0, 1))).toBeUndefined();
});
it('startet den offiziellen Client isoliert ohne Kontozugang und ohne eingebaute Werkzeuge', async () => {
  const client = new Codex('', vi.fn());
  try {
    expect(
      await client.startThread('Test', [
        {
          type: 'function',
          name: 'probe',
          description: 'Probe',
          inputSchema: { type: 'object', properties: {} },
        },
      ]),
    ).toBeTruthy();
    expect((await client.startThread('Test', [], 'fast')).model).toMatch(/-luna$/);
    expect((await client.startThread('Test', [], 'worker')).model).toMatch(/-sol$/);
  } finally {
    client.close();
  }
}, 25000);
it('verwirft abgebrochene, ersetzte und abgelaufene Anmeldungen', async () => {
  vi.useFakeTimers();
  const logins = new ProviderLogins();
  const a = await logins.start(google);
  const b = await logins.start(google);
  expect(() => logins.take(a.id, true)).toThrow();
  expect(logins.take(b.id, true)).toBeNull();
  await expect(
    logins.callback(new URL(b.url).searchParams.get('state') ?? '', 'code'),
  ).rejects.toThrow();
  const c = await logins.start(google);
  vi.advanceTimersByTime(600001);
  expect(() => logins.take(c.id, false)).toThrow();
  await expect(
    logins.start({ ...google, origin: 'http://192.168.1.1' } as ProviderLogin),
  ).rejects.toThrow();
});
it('verknüpft Google nur mit gültigem State, PKCE und Bestätigung, erneuert verschlüsselte Zugangsdaten nach Neustart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'provider-test-'));
  const store = new Store(':memory:');
  const account = new ClaudeAccount(dir, () => Promise.reject(new Error()), {});
  const create = () =>
    new Providers({
      dir,
      store,
      account,
      meter: new Meter(':memory:'),
      claudeUsage: () => Promise.resolve(null),
      claude: {
        run: () => {
          throw new Error();
        },
      },
    });
  const api = create();
  const mock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ access_token: 'access-old', refresh_token: 'refresh-test', expires_in: 30 }),
    )
    .mockResolvedValueOnce(Response.json({ data: [{ id: 'main' }, { id: 'review' }] }))
    .mockResolvedValueOnce(Response.json({ access_token: 'access-new', expires_in: 3600 }))
    .mockResolvedValueOnce(
      Response.json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }),
    );
  vi.stubGlobal('fetch', mock);
  try {
    const { id, url } = await api.logins.start(google);
    const query = new URL(url).searchParams;
    expect(query.get('redirect_uri')).toBe('https://jarv.example/connect/gemini');
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(url).not.toContain('private-test-only');
    expect(await api.finish(id, false)).toBe(false);
    await expect(api.logins.callback('wrong', 'code')).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
    const state = query.get('state') ?? '';
    await api.logins.callback(state, 'code');
    await expect(api.logins.callback(state, 'code')).rejects.toThrow();
    expect(api.status().provider).toBeUndefined();
    expect(await api.finish(id, false)).toBe(true);
    expect(mock.mock.calls[0]?.[1]?.body).toContain('code_verifier=');
    expect(mock.mock.calls[1]?.[1]?.headers).toMatchObject({ 'x-goog-user-project': 'jarv-test' });
    const next = create();
    expect(next.status()).toMatchObject({ provider: 'gemini', login: 'google' });
    const events = [];
    for await (const event of next.run({
      prompt: 'test',
      systemPrompt: 'test',
      purpose: 'chat',
      sessionId: null,
      tools: [],
      context: {
        signal: new AbortController().signal,
        conversationId: 'abc',
        attach: vi.fn(),
        gesture: vi.fn(),
        offerChoices: vi.fn(),
      },
    }))
      events.push(event);
    expect(events.at(-1)).toEqual({ type: 'done', sessionId: 'api:google' });
    expect(mock.mock.calls[3]?.[1]?.headers).toMatchObject({ authorization: 'Bearer access-new' });
    expect(readFileSync(join(dir, 'api-provider.json'), 'utf8')).not.toMatch(
      /access-new|refresh-test|private-test-only/,
    );
    next.disconnect();
    expect(create().status().provider).toBeUndefined();
  } finally {
    api.close();
    store.close();
    rmSync(dir, { recursive: true });
  }
});

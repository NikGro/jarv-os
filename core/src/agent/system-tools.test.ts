import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Approvals } from '../approvals.js';
import type { RpcHandler } from '../rpc.js';
import { ensureCreature } from '../server.js';
import { currentSettings, ensureSettings } from '../settings.js';
import { Store } from '../store.js';
import type { RunContext } from './provider.js';
import { createSystemTools } from './system-tools.js';

function setup() {
  const store = new Store(':memory:');
  ensureSettings(store);
  ensureCreature(store);
  const approvals = new Approvals({ store, timeZone: () => 'Europe/Berlin' });
  const calls: [string, unknown][] = [];
  const answers: Record<string, unknown> = {
    'access.sessions': [{ id: 'handy', name: 'iPhone' }],
    'remote.status': { state: 'online', link: 'jarvos://pair?d=1' },
  };
  const rpc = ((method: string, params: unknown) => {
    calls.push([method, params]);
    return Promise.resolve(answers[method] ?? (method.endsWith('.list') ? [] : null));
  }) as RpcHandler;
  const tools = createSystemTools({
    store,
    approvals,
    rpc,
    dataDir: mkdtempSync(join(tmpdir(), 'jarvos-system-')),
    localUrl: 'http://jarv-os.local',
  });
  const attached: string[] = [];
  const context = {
    conversationId: 'chat',
    signal: new AbortController().signal,
    attach: (id: string) => attached.push(id),
  } as unknown as RunContext;
  const run = async (name: string, args: Record<string, unknown>) =>
    await tools.find((tool) => tool.name === name)?.run(args, context);
  return { store, approvals, calls, attached, run };
}

describe('Jarv-OS bedienen', () => {
  it('zeigt Zustand, Ressourcen und den Kopplungs-Link', async () => {
    const { run, calls } = setup();
    const state = JSON.parse(
      (await run('read_system', { sections: ['settings', 'resources', 'iphone_app'] })) ?? '',
    ) as Record<string, Record<string, unknown>>;
    expect(state.settings?.current).toMatchObject({ proactivity: 'medium' });
    expect(state.settings?.current).not.toHaveProperty('approvals');
    expect(state.resources?.cpus).toBeGreaterThan(0);
    expect(state.iphone_app).toMatchObject({ link: 'jarvos://pair?d=1' });
    expect(calls).toContainEqual(['remote.status', { local: 'http://jarv-os.local' }]);
  });

  it('ändert einzelne Einstellungen und lässt den Rest stehen', async () => {
    const { run, store } = setup();
    await run('change_settings', { area: 'settings', changes: { speech: { autoRead: true } } });
    expect(currentSettings(store).speech).toEqual({ engine: 'local', autoRead: true });
    await run('change_settings', { area: 'creature', changes: { color: '#123456' } });
    expect(store.byKind('creature')[0]?.data.color).toBe('#123456');
  });

  it('lässt Freigaben, Unbekanntes und falsche Zeitzonen nicht zu', async () => {
    const { run, store } = setup();
    for (const changes of [
      { approvals: { mode: 'open' } },
      { unbekannt: 1 },
      { timezone: 'Mond/Krater' },
    ])
      await expect(run('change_settings', { area: 'settings', changes })).rejects.toThrow();
    expect(currentSettings(store).approvals.mode).toBe('ask');
  });

  it('fragt vor Folgenreichem und nennt dabei den Namen', async () => {
    const { run, store, approvals, calls, attached } = setup();
    const revoked = ['access.revoke', { id: 'handy' }];
    const reply = run('control_system', { request: 'access.revoke', params: { id: 'handy' } });
    await expect.poll(() => attached.length).toBe(1);
    expect(calls).not.toContainEqual(revoked);
    expect(store.byKind('approval')[0]?.data).toMatchObject({ risk: 'system' });
    expect(store.byKind('approval')[0]?.data.command).toContain('iPhone');
    approvals.decide(attached[0] ?? '', 'once');
    await reply;
    expect(calls).toContainEqual(revoked);
  });

  it('sucht ohne Rückfrage nach Updates', async () => {
    const { run, calls, attached } = setup();
    await run('control_system', { request: 'system.update', params: { request: 'check' } });
    expect(attached).toEqual([]);
    expect(calls).toContainEqual(['system.update', { request: 'check' }]);
  });
});

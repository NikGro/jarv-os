import { mkdirSync, mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { createWorkspaceServer } from '@jarvos/workspace/server';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { TERMINAL_PATH, TOKEN_PROTOCOL_PREFIX, SYNC_PROTOCOL } from '@jarvos/schema';
import { Access } from './access.js';
import type { RunContext } from './agent/provider.js';
import { createWorkspaceTools } from './agent/workspace-tools.js';
import { Approvals } from './approvals.js';
import { Jobs } from './jobs.js';
import { ensureSettings } from './proactive.js';
import { createCoreServer } from './server.js';
import { Store } from './store.js';
import { Vault } from './vault.js';
import { ensureWorkspaceKey, Workspace, WorkspaceError } from './workspace.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
  );
  return `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

/** Startet einen echten Arbeitsplatz-Dienst in einem Temp-Ordner. */
async function startWorkspace(): Promise<{ workspace: Workspace; home: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-arbeitsplatz-'));
  const key = ensureWorkspaceKey(join(dir, 'geheim', 'schluessel'));
  const home = join(dir, 'zuhause');
  mkdirSync(home);
  const address = await listen(createWorkspaceServer({ home, key: () => key }));
  return { workspace: new Workspace(`http://${address}`, key), home };
}

describe('Arbeitsplatz', () => {
  it('legt den Schlüssel einmal an und liest ihn danach wieder', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'a', 'schluessel');
    const key = ensureWorkspaceKey(file);
    expect(key).toHaveLength(43);
    expect(ensureWorkspaceKey(file)).toBe(key);
  });

  it('führt Befehle im Verlauf, schon während sie laufen', async () => {
    const { workspace } = await startWorkspace();
    let events = 0;
    workspace.commands.subscribe(() => {
      events += 1;
      if (events === 1) expect(workspace.history()[0]?.result).toBeNull();
    });
    await workspace.exec('echo hallo');
    expect(events).toBe(2);
    expect(workspace.history()).toMatchObject([
      { command: 'echo hallo', cwd: null, result: { exitCode: 0, stdout: 'hallo\n' } },
    ]);
  });

  it('meldet einen nicht erreichbaren Arbeitsplatz', async () => {
    const workspace = new Workspace('http://127.0.0.1:9', 'x');
    expect((await workspace.status()).state).toBe('offline');
    await expect(workspace.list()).rejects.toBeInstanceOf(WorkspaceError);
  });

  it('gibt dem Agenten Shell und Dateien', async () => {
    const { workspace } = await startWorkspace();
    expect((await workspace.status()).state).toBe('online');
    const store = new Store(':memory:');
    ensureSettings(store);
    const approvals = new Approvals({ store, timeZone: () => 'Europe/Berlin' });
    const vault = new Vault({ dir: mkdtempSync(join(tmpdir(), 'jarvos-')), store });
    vault.save('anna', { name: 'NAS', secret: 'sehr-geheim' });
    const jobs = new Jobs({ store, open: null });
    const tools = Object.fromEntries(
      createWorkspaceTools(workspace, approvals, jobs, vault).map((t) => [t.name, t]),
    );
    const context: RunContext = {
      person: 'anna',
      conversationId: 'c1',
      signal: new AbortController().signal,
      attach: () => undefined,
      offerChoices: () => undefined,
      gesture: () => undefined,
    };
    let changes = 0;
    workspace.changes.subscribe(() => changes++);

    const run = (name: string, input: Record<string, unknown>) =>
      (tools[name]?.run as (input: unknown, context: RunContext) => Promise<string>)(
        input,
        context,
      );
    expect(await run('write_file', { path: 'notizen/a.txt', content: 'hallo' })).toBe(
      'Saved notizen/a.txt',
    );
    expect(await run('read_file', { path: 'notizen/a.txt' })).toBe('hallo');
    expect(await run('run_command', { command: 'cat a.txt; exit 3', cwd: 'notizen' })).toBe(
      'Exit code 3.\nstdout:\nhallo',
    );
    expect(await run('run_command', { command: 'echo "$PW"', secrets: { PW: 'NAS' } })).toBe(
      'Exit code 0.\nstdout:\n[PW]\n',
    );
    expect(workspace.history().at(-1)).toMatchObject({
      command: 'echo "$PW"',
      result: { stdout: '[PW]\n' },
    });
    expect(vault.list('anna')[0]?.uses).toMatchObject([{ purpose: 'echo "$PW"' }]);
    expect(JSON.parse(await run('list_files', {}))).toMatchObject([
      { name: 'notizen', type: 'folder' },
    ]);
    expect(changes).toBe(3);
    await expect(workspace.read('../ausbruch')).rejects.toBeInstanceOf(WorkspaceError);
  });

  it('reicht das Terminal nur angemeldeten Sitzungen durch', async () => {
    const { workspace } = await startWorkspace();
    const dir = mkdtempSync(join(tmpdir(), 'jarvos-'));
    const access = new Access(join(dir, 'geheim'));
    const token = await access.setup('anna', 'richtig-geheim', { kind: 'app', name: 'Test' });
    const store = new Store(':memory:');
    cleanups.push(() => {
      store.close();
    });
    const address = await listen(createCoreServer(store, access, { workspace }));
    const url = `ws://${address}${TERMINAL_PATH}?cols=80&rows=24`;

    const refused = new WebSocket(url, [SYNC_PROTOCOL]);
    const status = await new Promise<number | undefined>((resolve) => {
      refused.on('unexpected-response', (_request, response) => {
        resolve(response.statusCode);
      });
      refused.on('open', () => {
        resolve(undefined);
      });
    });
    expect(status).toBe(401);

    const terminal = new WebSocket(url, [SYNC_PROTOCOL, `${TOKEN_PROTOCOL_PREFIX}${token}`]);
    cleanups.push(() => {
      terminal.close();
    });
    let output = '';
    const seen = new Promise<void>((resolve) => {
      terminal.on('message', (data: Buffer) => {
        output += data.toString('utf8');
        if (output.includes('jarvos-42')) resolve();
      });
    });
    terminal.on('open', () => {
      terminal.send(JSON.stringify({ type: 'input', data: 'echo jarvos-$((40+2))\n' }));
    });
    await seen;
    expect(output).toContain('jarvos-42');
  });
});

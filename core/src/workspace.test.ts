import { Mcp } from './mcp.js';
import { endpoint } from './mcp-transport.js';
import { writeFileSync } from 'node:fs';
import { mkdirSync, mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { createWorkspaceServer } from '@jarvos/workspace/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunContext } from './agent/provider.js';
import { createWorkspaceTools } from './agent/workspace-tools.js';
import { Approvals } from './approvals.js';
import { Jobs } from './jobs.js';
import { ensureSettings } from './settings.js';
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
    vault.save('anna', {
      name: 'NAS',
      fields: [{ label: 'password', secret: true, value: 'sehr-geheim' }],
    });
    const jobs = new Jobs({ store, open: null });
    const tools = Object.fromEntries(
      createWorkspaceTools(store, workspace, approvals, jobs, vault).map((t) => [t.name, t]),
    );
    const attached: string[] = [];
    const context: RunContext = {
      person: 'anna',
      conversationId: 'c1',
      signal: new AbortController().signal,
      attach: (id) => {
        attached.push(id);
      },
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
    await run('share_file', { path: 'notizen/a.txt' });
    expect(store.get(attached[0] ?? '')).toMatchObject({
      kind: 'file',
      data: { conversationId: 'c1', path: 'notizen/a.txt', name: 'a.txt', size: 5 },
    });
    await expect(run('share_file', { path: 'fehlt.txt' })).rejects.toBeInstanceOf(WorkspaceError);
    await expect(workspace.read('../ausbruch')).rejects.toBeInstanceOf(WorkspaceError);
  });
});

it('erkennt MCP-Abos im Arbeitsplatz und trennt sie beim Deaktivieren', async () => {
  const { workspace, home } = await startWorkspace();
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-mcp-'));
  const store = new Store(':memory:');
  const vault = new Vault({ store, dir });
  const news: string[] = [];
  ensureSettings(store);
  const mcp = new Mcp({
    dir,
    approvals: new Approvals({ store, timeZone: () => 'UTC' }),
    workspace,
    vault,
    advanced: () => true,
    news: (_owner, _label, text) => {
      news.push(text);
    },
  });
  writeFileSync(
    join(home, 'demo.cjs'),
    `
const send=msg=>console.log(JSON.stringify({jsonrpc:'2.0',...msg}))
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params}=JSON.parse(line)
 if(id==null)return
 if(method==='resources/subscribe' && params.uri==='test://poll')return send({id,error:{code:-32602,message:'No subscription'}})
 const uri='test://1'
 const result=method==='initialize'?{protocolVersion:params.protocolVersion,serverInfo:{name:'demo',version:'1'},capabilities:{resources:{subscribe:true}}}:method==='resources/list'?(params?.cursor==='second'?{resources:[{uri,name:'Test'}],nextCursor:'second'}:{resources:[{uri:'test://poll',name:'Poll'}],nextCursor:'second'}):method==='resources/read'?{contents:[{uri,text:'Nachricht'}]}:{}
 send({id,result})
 if(method==='resources/subscribe')setTimeout(()=>send({method:'notifications/resources/updated',params:{uri}}),80)
})`,
  );
  try {
    await mcp.add('a', { name: 'Demo', endpoint: 'node demo.cjs', local: true, vault: '' });
    expect(mcp.list('b')).toEqual([]);
    expect(mcp.list('a')).toMatchObject([{ instant: true, state: 'connected' }]);
    await vi.waitFor(() => {
      expect(news).toEqual(['Nachricht']);
    });
    const id = mcp.list('a')[0]?.id ?? '';
    await mcp.change('a', id, 'disable');
    expect(mcp.list('a')).toMatchObject([{ instant: false, state: 'off' }]);
    await mcp.change('a', id, 'delete');
    expect(mcp.list('a')).toEqual([]);
  } finally {
    mcp.close();
    vault.close();
    store.close();
  }
});
it('akzeptiert nur öffentliche HTTPS-Endpunkte ohne eingebettete Geheimnisse', () => {
  for (const bad of [
    'http://example.org',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://key@example.org',
    'https://example.org/?key=a',
  ])
    expect(() => endpoint(bad)).toThrow();
  expect(endpoint('https://example.org/mcp').hostname).toBe('example.org');
});

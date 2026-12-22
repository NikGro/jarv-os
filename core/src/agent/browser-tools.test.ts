import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorkspaceServer } from '@jarvos/workspace/server';
import { afterAll, describe, expect, it } from 'vitest';
import { Store } from '../store.js';
import { Vault } from '../vault.js';
import { ensureWorkspaceKey, Workspace } from '../workspace.js';
import { createBrowserTools } from './browser-tools.js';
import type { RunContext } from './provider.js';

const chromium = process.env.JARVOS_CHROMIUM ?? '/opt/pw-browsers/chromium';
const servers: Server[] = [];
afterAll(() => {
  for (const server of servers) server.close();
});

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
}

describe.skipIf(!existsSync(chromium))('Browser-Werkzeuge', () => {
  it('tippen Passwörter aus dem Tresor, ohne sie dem Modell zu zeigen', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jarvos-browser-'));
    const key = ensureWorkspaceKey(join(root, 'schluessel'));
    const home = join(root, 'zuhause');
    mkdirSync(home);
    const workspace = new Workspace(
      await listen(createWorkspaceServer({ home, key: () => key, chromium })),
      key,
    );
    const site = await listen(
      createServer((_request, response) => {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(`<!doctype html><title>Konto</title><h1>Anmelden</h1>
          <input aria-label="Passwort" oninput="document.querySelector('h1').textContent = this.value">`);
      }),
    );
    const store = new Store(':memory:');
    const vault = new Vault({ dir: join(root, 'geheim'), store });
    vault.save('anna', {
      name: 'Konto',
      fields: [{ label: 'password', secret: true, value: 'sehr-geheim' }],
    });
    const context = { person: 'anna', conversationId: 'c1' } as RunContext;
    const tool = (name: string) => {
      const found = createBrowserTools(workspace, vault).find((t) => t.name === name);
      if (!found) throw new Error(name);
      return found;
    };

    const opened = await tool('browser_open').run({ url: site }, context);
    expect(opened).toContain(`URL: ${site}`);
    expect(opened).toContain('heading "Anmelden"');

    const typed = await tool('browser_type').run(
      { selector: 'role=textbox[name="Passwort"]', secret: 'Konto' },
      context,
    );
    expect(typed).not.toContain('sehr-geheim');
    expect(typed).toContain('heading "[PASSWORD]"');
    expect(workspace.browserView()?.snapshot).not.toContain('sehr-geheim');

    expect(await tool('browser_close').run({}, context)).toBe('The browser is closed.');
    expect(workspace.browserView()).toBeNull();
  }, 60_000);
});

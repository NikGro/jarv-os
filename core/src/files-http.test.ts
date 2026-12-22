import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILE_DOWNLOAD_PATH } from '@jarvos/schema';
import { createWorkspaceServer } from '@jarvos/workspace/server';
import { afterEach, expect, it } from 'vitest';
import type { Access } from './access.js';
import { handleFiles } from './files-http.js';
import { Workspace } from './workspace.js';

const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
});
async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

it('lädt nur angemeldeten Personen Dateien aus dem Zuhause herunter', async () => {
  const home = join(mkdtempSync(join(tmpdir(), 'jarvos-dateien-')), 'zuhause');
  mkdirSync(home);
  const content = Buffer.alloc(300_000, 7);
  writeFileSync(join(home, 'Übersicht 1.bin'), content);
  writeFileSync(join(home, 'leer.txt'), '');
  const workspace = new Workspace(
    await listen(createWorkspaceServer({ home, key: () => 'k' })),
    'k',
  );
  const access = {
    authenticate: (token: string | null) => (token === 'gut' ? { id: 'anna' } : null),
  } as unknown as Access;
  const origin = await listen(
    createServer((request, response) => {
      if (!handleFiles(workspace, access, request, response)) response.writeHead(418).end();
    }),
  );
  const get = (path: string, token = 'gut') =>
    fetch(`${origin}${FILE_DOWNLOAD_PATH}?path=${encodeURIComponent(path)}`, {
      headers: { authorization: `Bearer ${token}` },
    });

  expect((await get('Übersicht 1.bin', 'falsch')).status).toBe(401);
  const file = await get('Übersicht 1.bin');
  expect(file.status).toBe(200);
  expect(file.headers.get('content-disposition')).toBe(
    "attachment; filename*=UTF-8''%C3%9Cbersicht%201.bin",
  );
  expect(file.headers.get('x-content-type-options')).toBe('nosniff');
  expect(Buffer.from(await file.arrayBuffer()).equals(content)).toBe(true);
  expect(await (await get('leer.txt')).text()).toBe('');
  for (const path of ['fehlt.txt', '../geheim', '']) expect((await get(path)).status).toBe(404);
});

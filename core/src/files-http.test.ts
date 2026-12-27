import { symlinkSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILE_UPLOAD_PATH, FILE_DOWNLOAD_PATH } from '@jarvos/schema';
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

  symlinkSync(join(home, 'leer.txt'), join(home, 'symlink'));
  expect((await get('symlink')).status).toBe(404);
  writeFileSync(join(home, '..', 'outside.txt'), 'privat');
  symlinkSync(join(home, '..'), join(home, 'outside'));
  expect((await get('outside/outside.txt')).status).toBe(404);
  await expect(workspace.read('outside/outside.txt')).rejects.toThrow();
  const post = (name: string, token = 'gut', type = 'application/octet-stream') =>
    fetch(origin + FILE_UPLOAD_PATH + '?name=' + encodeURIComponent(name), {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': type },
      body: content,
    });
  expect((await post('a', 'falsch')).status).toBe(401);
  expect((await post('a', 'gut', 'text/plain')).status).toBe(400);
  for (const name of ['../a', '.env', 'a/b', 'a\\b', ''])
    expect((await post(name)).status).toBe(400);
  const paths = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const response = await post('Übersicht 1.bin');
    expect(response.status).toBe(201);
    const file = (await response.json()) as { path: string };
    paths.add(file.path);
    expect(Buffer.from(await (await get(file.path)).arrayBuffer()).equals(content)).toBe(true);
  }
  expect(paths.size).toBe(2);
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

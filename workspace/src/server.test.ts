import { mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createWorkspaceServer } from './server.js';

const home = mkdtempSync(join(tmpdir(), 'jarvos-zuhause-'));
const KEY = 'schluessel-fuer-den-test-1234';
const server = createWorkspaceServer({ home, key: () => KEY });
let origin = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function call(path: string, body: unknown, key = KEY) {
  const response = await fetch(`http://${origin}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('Arbeitsplatz', () => {
  it('lehnt Anfragen ohne den Schlüssel des Cores ab', async () => {
    expect((await call('/exec', { command: 'id' }, 'falsch')).status).toBe(401);
    expect((await fetch(`http://${origin}/health`)).status).toBe(200);
  });

  it('führt Befehle im Zuhause aus und meldet Ausgabe und Exit-Code', async () => {
    const { body } = await call('/exec', { command: 'pwd; echo fehler >&2; exit 3' });
    expect(body.result).toMatchObject({
      exitCode: 3,
      stdout: `${home}\n`,
      stderr: 'fehler\n',
      timedOut: false,
    });
  });

  it('beendet zu lange Befehle samt Kindprozessen', async () => {
    const { body } = await call('/exec', { command: 'sleep 30 & sleep 30', timeoutMs: 1000 });
    expect(body.result).toMatchObject({ timedOut: true });
  });

  it('kürzt sehr lange Ausgaben', async () => {
    const { body } = await call('/exec', { command: 'head -c 200000 /dev/zero | tr "\\0" a' });
    const result = body.result as { stdout: string; truncated: boolean };
    expect(result.truncated).toBe(true);
    expect(result.stdout.length).toBe(64 * 1024);
  });

  it('liest, schreibt, listet und löscht Dateien, aber nur im Zuhause', async () => {
    await call('/files/write', { path: 'projekte/notiz.md', content: '# Hallo' });
    writeFileSync(join(home, 'bild.bin'), Buffer.from([0, 1, 2]));
    expect((await call('/files/list', { path: '' })).body.result).toMatchObject([
      { name: 'projekte', type: 'folder' },
      { name: 'bild.bin', type: 'file', size: 3 },
    ]);
    expect((await call('/files/read', { path: 'projekte/notiz.md' })).body.result).toMatchObject({
      content: '# Hallo',
      binary: false,
    });
    expect((await call('/files/read', { path: 'bild.bin' })).body.result).toMatchObject({
      content: null,
      binary: true,
    });
    const outside = await call('/files/read', { path: '../../etc/passwd' });
    expect(outside.status).toBe(400);
    expect(outside.body.error).toContain('außerhalb');
    await call('/files/delete', { path: 'projekte' });
    expect((await call('/files/list', { path: '' })).body.result).toHaveLength(1);
  });

  it('öffnet ein echtes Terminal mit der gewünschten Größe', async () => {
    const socket = new WebSocket(`ws://${origin}/terminal?cols=100&rows=30`, {
      headers: { authorization: `Bearer ${KEY}` },
    });
    let output = '';
    socket.on('message', (data: Buffer) => {
      output += data.toString('utf8');
    });
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(JSON.stringify({ type: 'input', data: 'stty size; echo fertig-$((40+2))\n' }));
    await expect.poll(() => output, { timeout: 5000 }).toMatch(/30 100[\s\S]*fertig-42/);
    socket.send(JSON.stringify({ type: 'resize', cols: 120, rows: 40 }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    socket.send(JSON.stringify({ type: 'input', data: 'stty size\n' }));
    await expect.poll(() => output, { timeout: 5000 }).toContain('40 120');
    socket.close();
  });

  it('lässt kein Terminal ohne Schlüssel zu', async () => {
    const socket = new WebSocket(`ws://${origin}/terminal`);
    const failed = await new Promise<boolean>((resolve) => {
      socket.on('open', () => {
        resolve(false);
      });
      socket.on('error', () => {
        resolve(true);
      });
    });
    expect(failed).toBe(true);
  });
});

import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MOVE_FILE_LIMIT } from '@jarvos/schema';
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
    // Importierte Dateien kommen in Base64, bis zur Obergrenze eines Imports.
    const large = Buffer.alloc(MOVE_FILE_LIMIT, 7).toString('base64');
    expect((await call('/files/store', { path: 'import/a.bin', base64: large })).status).toBe(200);
    expect((await call('/files/list', { path: 'import' })).body.result).toMatchObject([
      { name: 'a.bin', size: MOVE_FILE_LIMIT },
    ]);
    await call('/files/delete', { path: 'import' });
    const outside = await call('/files/read', { path: '../../etc/passwd' });
    expect(outside.status).toBe(400);
    expect(outside.body.error).toContain('außerhalb');
    await call('/files/delete', { path: 'projekte' });
    expect((await call('/files/list', { path: '' })).body.result).toHaveLength(1);
  });

  const openWatch = async (start: unknown) => {
    const socket = new WebSocket(`ws://${origin}/watch`, {
      headers: { authorization: `Bearer ${KEY}` },
    });
    const messages: unknown[] = [];
    socket.on('message', (data: Buffer) => {
      messages.push(JSON.parse(data.toString('utf8')));
    });
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(JSON.stringify(start));
    return { socket, messages };
  };

  it('meldet jede Zeile eines Befehls und bei Fehlern die letzten Zeilen', async () => {
    const { messages } = await openWatch({
      command: 'echo eins; echo zwei >&2; sleep 0.2; echo zuletzt; exit 4',
    });
    await expect.poll(() => messages.length, { timeout: 5000 }).toBe(4);
    expect(messages).toEqual(
      expect.arrayContaining([
        { type: 'line', text: 'eins' },
        { type: 'line', text: 'zwei' },
        { type: 'line', text: 'zuletzt' },
        { type: 'exit', code: 4, error: expect.stringMatching(/zuletzt$/) as unknown },
      ]),
    );
  });

  it('weckt mit jarvos-prompt den Agenten und gibt mit jarvos-event Neues weiter, nur im Ablauf eines Auslösers', async () => {
    const run = await openWatch({
      command:
        'jarvos-prompt "Sag Bescheid" "$JARVOS_PAYLOAD"; jarvos-prompt "Nur Auftrag"; jarvos-event; jarvos-event "Neue Mail"',
      env: { JARVOS_PAYLOAD: '{"a":1}' },
      prompts: true,
    });
    await expect.poll(() => run.messages.length, { timeout: 5000 }).toBe(5);
    expect(run.messages).toEqual([
      { type: 'prompt', text: 'Sag Bescheid', data: '{"a":1}' },
      { type: 'prompt', text: 'Nur Auftrag', data: null },
      { type: 'event', data: '{"a":1}' },
      { type: 'event', data: 'Neue Mail' },
      { type: 'exit', code: 0, error: '' },
    ]);

    const plain = await openWatch({ command: 'jarvos-prompt "Hallo"' });
    await expect
      .poll(() => plain.messages.at(-1), { timeout: 5000 })
      .toMatchObject({
        type: 'exit',
        code: 1,
        error: expect.stringContaining('Auslöser') as unknown,
      });
  });

  it('beendet einen Befehl mit der Verbindung', async () => {
    const marker = join(home, 'beobachter.pid');
    const { socket } = await openWatch({ command: `echo $$ > ${marker}; sleep 60` });
    await expect.poll(() => existsSync(marker), { timeout: 5000 }).toBe(true);
    const pid = Number(readFileSync(marker, 'utf8'));
    socket.close();
    await expect
      .poll(
        () => {
          try {
            process.kill(pid, 0);
            return true;
          } catch {
            return false;
          }
        },
        { timeout: 5000 },
      )
      .toBe(false);
  });
});

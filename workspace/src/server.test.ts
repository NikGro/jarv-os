import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

  it('meldet von einem Beobachter nur die passenden Zeilen und das Ende', async () => {
    const socket = new WebSocket(`ws://${origin}/watch`, {
      headers: { authorization: `Bearer ${KEY}` },
    });
    const messages: unknown[] = [];
    socket.on('message', (data: Buffer) => {
      messages.push(JSON.parse(data.toString('utf8')));
    });
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(
      JSON.stringify({
        command: 'echo "web läuft"; echo "db STOPPED" >&2; sleep 0.2; echo "zuletzt"; exit 4',
        pattern: 'stopped|died',
        ignoreCase: true,
      }),
    );
    await expect.poll(() => messages.length, { timeout: 5000 }).toBe(2);
    expect(messages).toEqual([
      { type: 'line', text: 'db STOPPED' },
      { type: 'exit', code: 4, error: expect.stringMatching(/STOPPED\nzuletzt$/) as unknown },
    ]);
  });

  it('meldet ohne Filter jede Zeile, wie bei einem Hintergrundprozess', async () => {
    const socket = new WebSocket(`ws://${origin}/watch`, {
      headers: { authorization: `Bearer ${KEY}` },
    });
    const messages: unknown[] = [];
    socket.on('message', (data: Buffer) => {
      messages.push(JSON.parse(data.toString('utf8')));
    });
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(JSON.stringify({ command: 'echo eins; echo zwei >&2' }));
    await expect.poll(() => messages.length, { timeout: 5000 }).toBe(3);
    expect(messages).toEqual(
      expect.arrayContaining([
        { type: 'line', text: 'eins' },
        { type: 'line', text: 'zwei' },
        { type: 'exit', code: 0, error: '' },
      ]),
    );
  });

  it('beendet einen Beobachter mit der Verbindung und meldet kaputte Filter', async () => {
    const open = async (start: unknown) => {
      const socket = new WebSocket(`ws://${origin}/watch`, {
        headers: { authorization: `Bearer ${KEY}` },
      });
      const messages: { type: string; error?: string }[] = [];
      socket.on('message', (data: Buffer) => {
        messages.push(JSON.parse(data.toString('utf8')) as { type: string });
      });
      await new Promise((resolve) => socket.on('open', resolve));
      socket.send(JSON.stringify(start));
      return { socket, messages };
    };
    const broken = await open({ command: 'echo a', pattern: '(' });
    await expect.poll(() => broken.messages.at(-1)?.error ?? '', { timeout: 5000 }).toMatch(/\(/);

    const marker = join(home, 'beobachter.pid');
    const { socket } = await open({ command: `echo $$ > ${marker}; sleep 60`, pattern: 'x' });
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

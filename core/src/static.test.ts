import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Access } from './access.js';
import { createCoreServer } from './server.js';
import { Store } from './store.js';

const base = mkdtempSync(join(tmpdir(), 'jarvos-web-'));
const webDir = join(base, 'dist');
mkdirSync(join(webDir, 'assets'), { recursive: true });
writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>Jarv-OS</title>');
writeFileSync(join(webDir, 'assets', 'index-abc.js'), 'console.log(1)');
writeFileSync(join(base, 'geheim.txt'), 'nicht ausliefern');

const store = new Store(':memory:');
const server = createCoreServer(store, new Access(join(base, 'geheim')), { webDir });
let origin = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  store.close();
});

describe('Auslieferung der Web-GUI', () => {
  it('liefert die Startseite ohne Dauer-Cache', async () => {
    const response = await fetch(`${origin}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(await response.text()).toContain('Jarv-OS');
  });

  it('cacht Dateien mit Hash dauerhaft', async () => {
    const response = await fetch(`${origin}/assets/index-abc.js`);
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(response.headers.get('cache-control')).toContain('immutable');
  });

  it.each(['br', 'gzip'])('komprimiert Text mit %s, wenn der Browser es kann', async (encoding) => {
    const response = await fetch(`${origin}/assets/index-abc.js`, {
      headers: { 'accept-encoding': encoding },
    });
    expect(response.headers.get('content-encoding')).toBe(encoding);
    expect(await response.text()).toBe('console.log(1)');
    const plain = await fetch(`${origin}/`, { headers: { 'accept-encoding': 'identity' } });
    expect(plain.headers.get('content-encoding')).toBeNull();
  });

  it('verlässt das Verzeichnis nicht und lässt die API in Ruhe', async () => {
    expect((await fetch(`${origin}/%2e%2e/geheim.txt`)).status).toBe(404);
    expect((await fetch(`${origin}/fehlt.js`)).status).toBe(404);
    expect(await (await fetch(`${origin}/health`)).json()).toMatchObject({ ok: true });
  });
});

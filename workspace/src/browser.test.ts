import { existsSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser } from './browser.js';

/** Chromium für den Test; ohne ihn entfällt der Test. */
const chromium = process.env.JARVOS_CHROMIUM ?? '/opt/pw-browsers/chromium';
const page = `<!doctype html><title>Anmeldung</title>
<form onsubmit="event.preventDefault(); document.querySelector('h1').textContent = 'Hallo ' + this.name.value">
  <h1>Willkommen</h1>
  <label>Name <input name="name"></label>
  <button>Weiter</button>
</form>`;

const site = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(page);
});
let url = '';
const browser = new Browser(mkdtempSync(join(tmpdir(), 'jarvos-browser-')), chromium);

beforeAll(async () => {
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${String((site.address() as AddressInfo).port)}/`;
});
afterAll(async () => {
  await browser.close();
  await new Promise((resolve) => site.close(resolve));
});

describe.skipIf(!existsSync(chromium))('Browser', () => {
  it('öffnet Seiten, tippt, klickt und zeigt Seitenbaum und Bildschirmfoto', async () => {
    const opened = await browser.run({ type: 'open', url });
    expect(opened).toMatchObject({ url, title: 'Anmeldung' });
    expect(opened?.snapshot).toContain('heading "Willkommen"');
    expect(opened?.screenshot.length).toBeGreaterThan(1000);

    await browser.run({ type: 'type', selector: 'input[name=name]', text: 'Jarv' });
    const clicked = await browser.run({ type: 'click', selector: 'role=button[name="Weiter"]' });
    expect(clicked?.snapshot).toContain('heading "Hallo Jarv"');
  }, 60_000);

  it('meldet Elemente, die es nicht gibt, als verständlichen Fehler', async () => {
    await expect(browser.run({ type: 'click', selector: '#gibt-es-nicht' })).rejects.toThrow(
      /Timeout/,
    );
  }, 60_000);

  it('schließt den Browser auf Wunsch', async () => {
    expect(await browser.run({ type: 'close' })).toBeNull();
  });
});

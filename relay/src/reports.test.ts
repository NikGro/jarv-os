import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createRelayServer } from './server.js';

const servers: Server[] = [];
let directory: string;
let relay: string;
let received: { authorization: string | undefined; title: string; body: string }[];
let answer: number;

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'berichte-'));
  writeFileSync(join(directory, 'github-token'), 'geheim\n');
  received = [];
  answer = 201;
  const api = await listen(
    createServer((request, response) => {
      let text = '';
      request.on('data', (chunk: Buffer) => (text += chunk.toString()));
      request.on('end', () => {
        const issue = JSON.parse(text) as { title: string; body: string };
        received.push({ authorization: request.headers.authorization, ...issue });
        response
          .writeHead(answer)
          .end(JSON.stringify({ number: 7, html_url: `https://github.com${request.url ?? ''}/7` }));
      });
    }),
  );
  relay = await listen(
    createRelayServer({ reports: { directory, repository: 'a/b', api, perAddress: 2 } }),
  );
});
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  rmSync(directory, { recursive: true });
});

const send = (report: object) =>
  fetch(`${relay}/reports`, { method: 'POST', body: JSON.stringify(report) });

it('trägt einen Bericht als Issue ein und behält den Kontakt für sich', async () => {
  const response = await send({
    text: 'App hängt\nFrag @jemand, siehe #1 ![x](https://x) <img>',
    contact: 'a@example.org',
    debug: 'Zeile\n```\n@ausbruch',
  });
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({
    number: 7,
    url: 'https://github.com/repos/a/b/issues/7',
  });
  const [issue] = received;
  expect(issue).toMatchObject({ authorization: 'Bearer geheim', title: 'App hängt' });
  expect(issue?.body).toContain('@\u200bjemand, siehe #\u200b1 \\!\\[x\\](https://x) &lt;img>');
  expect(issue?.body).toContain('````text\nZeile\n```\n@ausbruch\n````');
  expect(issue?.body).not.toContain('example.org');
  expect(readFileSync(join(directory, 'kontakte.txt'), 'utf8')).toBe('#7 a@example.org\n');
});

it('begrenzt Berichte je Adresse und lehnt Unbrauchbares ab', async () => {
  expect((await send({ text: ' ' })).status).toBe(400);
  expect((await send({ text: 'x', debug: 'y'.repeat(200_000) })).status).toBe(400);
  expect((await fetch(`${relay}/reports`)).status).toBe(405);
  expect((await send({ text: 'eins' })).status).toBe(201);
  expect((await send({ text: 'zwei' })).status).toBe(201);
  expect((await send({ text: 'drei' })).status).toBe(429);
  expect(received).toHaveLength(2);
});

it('sagt, wenn der Zugang fehlt oder GitHub ablehnt', async () => {
  answer = 401;
  expect((await send({ text: 'eins' })).status).toBe(502);
  rmSync(join(directory, 'github-token'));
  expect((await send({ text: 'zwei' })).status).toBe(503);
});

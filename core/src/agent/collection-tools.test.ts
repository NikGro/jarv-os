import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createWorkspaceServer } from '@jarvos/workspace/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureWorkspaceKey, Workspace } from '../workspace.js';
import { createCollectionTools, loadCollection } from './collection-tools.js';
import type { RunContext } from './provider.js';

let server: Server | undefined;
afterEach(() => {
  server?.close();
  vi.restoreAllMocks();
});

function collection(tools: Record<string, { json: unknown; script?: string }>): string {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-tools-'));
  for (const [folder, { json, script = 'echo ok' }] of Object.entries(tools)) {
    mkdirSync(join(dir, folder));
    writeFileSync(join(dir, folder, 'tool.json'), JSON.stringify(json));
    writeFileSync(join(dir, folder, 'run.sh'), script);
  }
  return dir;
}

const context = { person: 'anna', conversationId: 'c1' } as RunContext;

describe('Werkzeug-Sammlung', () => {
  it('liest die Sammlung im Repository', () => {
    const tools = loadCollection(resolve(import.meta.dirname, '../../../tools'), new Set());
    expect(tools.map((tool) => tool.name)).toContain('read_image_text');
  });

  it('überspringt Ungültiges und vergebene Namen', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const dir = collection({
      gut: { json: { name: 'say_hello', description: 'Says hello to someone.' } },
      kaputt: { json: { name: 'Bad Name', description: 'x' } },
      doppelt: { json: { name: 'run_command', description: 'Clashes with a Jarv-OS tool.' } },
    });
    expect(loadCollection(dir, new Set(['run_command'])).map((t) => t.name)).toEqual(['say_hello']);
  });

  it('führt das Skript im Arbeitsplatz mit den Eingaben aus', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jarvos-arbeitsplatz-'));
    const key = ensureWorkspaceKey(join(root, 'schluessel'));
    const home = join(root, 'zuhause');
    mkdirSync(home);
    server = createWorkspaceServer({ home, key: () => key });
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const workspace = new Workspace(`http://127.0.0.1:${String(port)}`, key);

    const dir = collection({
      gruss: {
        json: {
          name: 'say_hello',
          description: 'Says hello to someone.',
          input: {
            who: { type: 'string', description: 'Name' },
            loud: { type: 'boolean', description: 'Shout', optional: true },
          },
        },
        script: 'echo "Hallo $JARVOS_INPUT_WHO ($JARVOS_INPUT)"',
      },
      fehler: {
        json: { name: 'always_fails', description: 'Fails on purpose.' },
        script: 'echo kaputt >&2; exit 3',
      },
    });
    const [fails, hello] = createCollectionTools(loadCollection(dir, new Set()), workspace);
    expect(await hello?.run({ who: 'Ben; rm -rf ~' }, context)).toBe(
      'Hallo Ben; rm -rf ~ ({"who":"Ben; rm -rf ~"})',
    );
    expect(await fails?.run({}, context)).toBe('Failed (exit 3): kaputt');
  });
});

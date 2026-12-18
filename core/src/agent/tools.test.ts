import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Approvals } from '../approvals.js';
import { Journal } from '../journal.js';
import { Knowledge } from '../knowledge.js';
import { ensureSettings } from '../settings.js';
import { Skills } from '../skills.js';
import { Store } from '../store.js';
import type { RunContext } from './provider.js';
import { createTools } from './tools.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-tools-'));
  const store = new Store(':memory:');
  ensureSettings(store);
  const tools = createTools({
    store,
    knowledge: new Knowledge(join(dir, 'wissen')),
    journal: new Journal(':memory:'),
    skills: new Skills(join(dir, 'skills')),
    approvals: new Approvals({ store, timeZone: () => 'Europe/Berlin' }),
  });
  const tool = (name: string) => {
    const found = tools.find((t) => t.name === name);
    if (!found) throw new Error(`Kein Werkzeug ${name}`);
    return found;
  };
  const context = { person: 'anna', signal: new AbortController().signal } as RunContext;
  return { store, tool, context };
}

describe('Auslöser-Werkzeuge', () => {
  it('legt Webhooks für die Person an und nennt die Adresse mit Schlüssel', async () => {
    const { store, tool, context } = setup();
    const reply = await tool('create_webhook').run(
      { title: 'Nachtmodus endet', run: 'sleep 1200\njarvos-prompt "Briefing"' },
      context,
    );
    const webhook = Object.values(store.objects).find(
      (o): o is JarvObject<'webhook'> => o.kind === 'webhook',
    );
    expect(webhook?.data).toMatchObject({
      title: 'Nachtmodus endet',
      run: 'sleep 1200\njarvos-prompt "Briefing"',
      owner: 'anna',
    });
    expect(reply).toContain(`/hooks/${webhook?.id ?? ''}?key=${webhook?.data.key ?? ''}`);

    await tool('update_webhook').run({ id: webhook?.id, enabled: false }, context);
    expect(store.get(webhook?.id ?? '')?.data).toMatchObject({ enabled: false });
  });
});

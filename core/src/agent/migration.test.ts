import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MoveChange, JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Approvals } from '../approvals.js';
import { Jobs } from '../jobs.js';
import { Journal } from '../journal.js';
import { Knowledge } from '../knowledge.js';
import { ensureSettings } from '../settings.js';
import { Skills } from '../skills.js';
import { Store } from '../store.js';
import { Migration } from './migration.js';
import type { AgentProvider, AgentRunInput } from './provider.js';
import { createTools } from './tools.js';

function setup(provider: AgentProvider) {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-umzug-'));
  const store = new Store(':memory:');
  ensureSettings(store);
  const knowledge = new Knowledge(join(dir, 'wissen'));
  const skills = new Skills(join(dir, 'skills'));
  const journal = new Journal(':memory:');
  const jobs = new Jobs({ store, open: null, journal });
  const tools = createTools({
    store,
    knowledge,
    journal,
    skills,
    approvals: new Approvals({ store, timeZone: () => 'Europe/Berlin' }),
  });
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: 'anna' } },
    'system',
  ).id;
  const migration = new Migration({
    knowledge,
    skills,
    journal,
    provider,
    jobs,
    tools,
    mainConversation: () => conversationId,
  });
  const job = () =>
    Object.values(store.objects).find((o): o is JarvObject<'job'> => o.kind === 'job');
  return { migration, knowledge, skills, journal, job };
}

describe('Umzug', () => {
  it('sortiert den Export mit den Werkzeugen ein und zeigt sich als Helfer', async () => {
    const seen: AgentRunInput[] = [];
    const provider: AgentProvider = {
      async *run(options) {
        seen.push(options);
        const tool = (name: string) => options.tools.find((t) => t.name === name);
        await tool('write_user_memory')?.run({ content: 'Anna mag Tee.' }, options.context);
        await tool('add_journal_entry')?.run(
          { topic: 'Umzug geplant', summary: 'Im März über den Umzug gesprochen.' },
          options.context,
        );
        yield { type: 'text', delta: 'Gedächtnis und Journal ergänzt.' };
        yield { type: 'done', sessionId: 'test' };
      },
    };
    const { migration, knowledge, journal, job } = setup(provider);
    const changes: MoveChange[] = [];
    expect(await migration.run('anna', '# About me\nAnna mag Tee.', true, changes)).toBe(true);
    expect(knowledge.read('user', 'anna')).toBe('');
    for (const entry of changes) {
      migration.apply('anna', entry, 'test');
      migration.apply('anna', entry, 'test');
    }
    expect(journal.search('Umzug geplant', 10)).toHaveLength(1);

    expect(seen[0]?.prompt).toContain('Anna mag Tee.');
    expect(seen[0]?.tools.map((t) => t.name).sort()).toEqual([
      'add_journal_entry',
      'read_skill',
      'write_character',
      'write_skill',
      'write_user_memory',
    ]);
    expect(knowledge.read('user', 'anna')).toBe('Anna mag Tee.');
    expect(journal.search('Umzug', 10).map((e) => e.subject)).toContain('Umzug geplant');
    expect(job()?.data).toMatchObject({
      type: 'agent',
      state: 'done',
      output: 'Gedächtnis und Journal ergänzt.',
    });
  });

  it('lässt frühere Gespräche ohne Wunsch weg und meldet Fehler am Helfer', async () => {
    const seen: AgentRunInput[] = [];
    const provider: AgentProvider = {
      async *run(options) {
        seen.push(options);
        await Promise.resolve();
        yield { type: 'error', reason: 'limited', detail: 'Kein Kontingent' };
      },
    };
    const { migration, job } = setup(provider);
    await migration.run('anna', 'Notizen', false, []);
    expect(seen[0]?.tools.map((t) => t.name)).not.toContain('add_journal_entry');
    expect(job()?.data).toMatchObject({ state: 'failed', output: 'Kein Kontingent' });
  });
});

it('wertet einen leeren Antwortstrom als fehlgeschlagen', async () => {
  const { migration, job } = setup({
    async *run() {
      await Promise.resolve();
      yield { type: 'thinking' };
    },
  });
  expect(await migration.run('anna', 'Text', true, [])).toBe(false);
  expect(job()?.data.state).toBe('failed');
  migration.close();
});

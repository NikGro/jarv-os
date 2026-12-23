import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject, MoveChange } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Jobs } from '../jobs.js';
import { Journal } from '../journal.js';
import { Knowledge } from '../knowledge.js';
import type { MoveFile } from '../move-files.js';
import type { MoveRound } from '../moves.js';
import { ensureSettings } from '../settings.js';
import { Skills } from '../skills.js';
import { Store } from '../store.js';
import type { Workspace } from '../workspace.js';
import { Migration } from './migration.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';

type Call = (name: string, args: Record<string, unknown>) => Promise<string>;

/** Ein Helfer, der `script` abarbeitet; Fehler eines Werkzeugs bekommt er wie ein Modell zurück. */
function setup(script: (call: Call) => AsyncIterable<AgentOutput>) {
  const dir = mkdtempSync(join(tmpdir(), 'jarvos-import-'));
  const store = new Store(':memory:');
  ensureSettings(store);
  const knowledge = new Knowledge(join(dir, 'wissen'));
  const skills = new Skills(join(dir, 'skills'));
  const journal = new Journal(':memory:');
  const runs: AgentRunInput[] = [];
  const provider: AgentProvider = {
    run(input) {
      runs.push(input);
      return script(async (name, args) => {
        const tool = input.tools.find((item) => item.name === name);
        if (!tool) return `Unknown tool ${name}`;
        try {
          return await tool.run(args, input.context);
        } catch (error) {
          return `Error: ${error instanceof Error ? error.message : String(error)}`;
        }
      });
    },
  };
  const home = new Map<string, string>();
  const put = (path: string, content: string | Uint8Array) => {
    home.set(path, Buffer.from(content).toString());
    return Promise.resolve();
  };
  const conversationId = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { kind: 'main' } },
    'system',
  ).id;
  const migration = new Migration({
    store,
    knowledge,
    skills,
    journal,
    provider,
    jobs: new Jobs({ store, open: null, journal }),
    workspace: { write: put, store: put } as unknown as Workspace,
    mainConversation: () => conversationId,
  });
  const job = () =>
    Object.values(store.objects).find((o): o is JarvObject<'job'> => o.kind === 'job')?.data;
  return { migration, store, knowledge, skills, journal, home, runs, job };
}

function round(texts: Record<string, string | null>, chats = true): MoveRound {
  const files: MoveFile[] = Object.entries(texts).map(([name, text]) => ({
    name,
    text,
    size: text?.length ?? 3,
  }));
  return {
    files,
    share: files,
    chats,
    positions: {},
    changes: [],
    facts: [],
    points: [],
    signal: new AbortController().signal,
    moved: () => undefined,
  };
}

const done: AgentOutput = { type: 'done', sessionId: 'test' };

describe('Import', () => {
  it('macht aus den Dateien Vorschläge und übernimmt erst nach der Prüfung', async () => {
    const { migration, store, knowledge, skills, journal, home, job } = setup(
      async function* (call) {
        yield { type: 'text', delta: 'Ich sehe mir das an.' };
        yield { type: 'tool', name: 'read_import' };
        expect(await call('read_import', { name: 'memory.md', offset: 0 })).toBe('Anna mag Tee.');
        await call('collect_facts', { area: 'user', facts: ['Anna mag Tee.'] });
        await call('propose_note', { path: 'projekte/garten.md', content: 'Beete' });
        await call('propose_skill', {
          name: 'tee-kochen',
          description: 'Wenn Tee gewünscht ist',
          instructions: 'Ziehen lassen',
          files: [{ from: 'skills/tee/run.sh', path: 'scripts/run.sh' }],
        });
        await call('propose_trigger', {
          type: 'schedule',
          title: 'Morgens',
          repeat: { type: 'daily', time: '07:00', days: [1] },
          run: 'jarvos-prompt "Guten Morgen"',
        });
        await call('propose_journal_entry', { topic: 'Teesorten', summary: 'Im Mai', details: '' });
        yield { type: 'text', delta: 'Kalender neu verbinden' };
        yield done;
      },
    );
    const work = round({ 'memory.md': 'Anna mag Tee.', 'skills/tee/run.sh': 'echo Tee' });
    expect(await migration.sort(work)).toBe('Kalender neu verbinden');
    expect(work.positions).toEqual({ 'memory.md': 13 });
    expect(job()).toMatchObject({ state: 'done', output: 'Kalender neu verbinden' });
    expect(knowledge.read('user')).toBe('');
    expect(work.changes).toHaveLength(4);
    expect(work.facts).toEqual([{ area: 'user', text: 'Anna mag Tee.' }]);

    const files = new Map([['skills/tee/run.sh', Buffer.from('echo Tee')]]);
    await migration.keep(files);
    for (const change of work.changes) expect(await migration.apply(change, files)).toBeNull();
    expect(skills.readFile('tee-kochen', 'scripts/run.sh')).toBe('echo Tee');
    expect(journal.search('Teesorten', 10)).toHaveLength(1);
    expect(Object.fromEntries(home)).toEqual({
      'import/original/skills/tee/run.sh': 'echo Tee',
      'import/notizen/projekte/garten.md': 'Beete',
    });
    expect(store.byKind('schedule')[0]?.data).toMatchObject({ title: 'Morgens', enabled: false });
    migration.close();
  });

  it('gibt dem Helfer nur Lesen und Vorschlagen, ohne Gespräche, wenn sie nicht gewünscht sind', async () => {
    const { migration, runs } = setup(async function* () {
      yield await Promise.resolve(done);
    });
    expect(await migration.sort(round({ 'a.md': 'x' }, false))).toBe('');
    expect(runs[0]?.tools.map(({ name }) => name).sort()).toEqual([
      'collect_facts',
      'finish_files',
      'propose_note',
      'propose_skill',
      'propose_trigger',
      'read_import',
      'read_skill',
      'search_import',
    ]);
    migration.close();
  });

  it('führt gesammelte Fakten zum Gedächtnis zusammen', async () => {
    const { migration, runs } = setup(async function* (call) {
      expect(await call('propose_memory', { area: 'user', content: 'x'.repeat(4000) })).toContain(
        'Too long',
      );
      await call('propose_memory', { area: 'user', content: 'Mag Tee.' });
      yield { type: 'text', delta: 'Kalender' };
      yield done;
    });
    const { changes, signal } = round({});
    const facts = [{ area: 'user' as const, text: 'Trinkt gern Tee.' }];
    expect(await migration.merge({ facts, points: ['A', 'B'], changes, signal })).toBe('Kalender');
    expect(runs[0]?.prompt).toContain('- Trinkt gern Tee.');
    expect(changes).toEqual([{ kind: 'user', content: 'Mag Tee.', previous: '' }]);
    migration.close();
  });

  it('zeigt eine Notiz des anderen Helfers, bevor sie ersetzt wird', async () => {
    const { migration } = setup(async function* (call) {
      const note = { path: 'garten.md', content: 'Beete und Zaun' };
      expect(await call('propose_note', note)).toContain('Not saved yet');
      expect(await call('propose_note', note)).toBe('Added to the proposals');
      yield done;
    });
    const work = round({ 'a.md': 'x' });
    work.changes.push({ kind: 'note', path: 'garten.md', content: 'Beete' });
    await migration.sort(work);
    expect(work.changes).toEqual([{ kind: 'note', path: 'garten.md', content: 'Beete und Zaun' }]);
    migration.close();
  });

  it('liest je Durchgang nur begrenzt und merkt sich die Stelle', async () => {
    const { migration } = setup(async function* (call) {
      for (let offset = 0; offset < 150_000; offset += 30_000)
        await call('read_import', { name: 'lang.md', offset });
      expect(await call('read_import', { name: 'lang.md', offset: 150_000 })).toContain('enough');
      expect(await call('search_import', { query: 'NADEL' })).toContain('lang.md @');
      yield done;
    });
    const work = round({ 'lang.md': 'a'.repeat(200_000) + 'Nadel' });
    await migration.sort(work);
    expect(work.positions).toEqual({ 'lang.md': 150_000 });
    migration.close();
  });

  it('gibt einen Vorschlag zurück, wenn sich das Gedächtnis inzwischen geändert hat', async () => {
    const { migration, knowledge } = setup(async function* () {
      yield await Promise.resolve(done);
    });
    const change: MoveChange = { kind: 'user', content: 'Neu', previous: '' };
    knowledge.write('user', 'Zwischenstand');
    const again = await migration.apply(change, new Map());
    expect(again).toEqual({ ...change, previous: 'Zwischenstand' });
    expect(again && (await migration.apply(again, new Map()))).toBeNull();
    expect(knowledge.read('user')).toBe('Neu');
    migration.close();
  });

  it.each<[string, AgentOutput[]]>([
    ['Fehler', [{ type: 'error', reason: 'limited', detail: 'Kein Kontingent' }]],
    ['leeren Antwortstrom', [{ type: 'thinking' }]],
  ])('wertet einen %s als gescheitert', async (_, outputs) => {
    const { migration, job } = setup(async function* () {
      await Promise.resolve();
      yield* outputs;
    });
    expect(await migration.sort(round({ 'a.md': 'x' }))).toBeNull();
    expect(job()?.state).toBe('failed');
    migration.close();
  });
});

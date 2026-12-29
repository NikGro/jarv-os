import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Store } from '../store.js';
import { Jobs } from '../jobs.js';
import { TaskWatcher } from './task-watcher.js';
import type { AgentProvider, AgentTool } from './provider.js';
function setup(result: string, reserve = true, actual?: string, requires?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'tasks-'));
  const store = new Store(':memory:');
  const jobs = new Jobs({ store, open: null });
  const chat = store.dispatch(
    { type: 'object.create', kind: 'conversation', data: { title: 'Test' } },
    'user',
  ).id;
  const id = store.dispatch(
    { type: 'object.create', kind: 'task', data: { title: 'Test', notes: 'Ziel' } },
    'user',
  ).id;
  const notify = vi.fn();
  const provider: AgentProvider = {
    async *run(input) {
      await Promise.resolve();
      if (input.model === 'worker' && actual !== undefined) {
        await input.tools[0]?.run({ path: 'test', content: 'expected' }, input.context);
      }
      if (input.model !== 'worker') {
        expect(input.tools).toHaveLength(0);
        expect(input.sessionId).toBeNull();
      }
      yield {
        type: 'text',
        delta:
          input.model !== 'worker'
            ? JSON.stringify({ result, requires, summary: 'Stand' })
            : 'Beleg',
      };
      yield { type: 'done', sessionId: 'unused' };
    },
  };
  const create = (
    tools: AgentTool[] = [
      { name: 'write_file', input: {}, description: 'test', run: () => 'Saved test' },
    ],
  ) =>
    new TaskWatcher({
      store,
      dir,
      jobs,
      notify,
      provider,
      tools,
      resources: () => ({ memory: 'Testumgebung', skills: 'Geräte prüfen' }),
      readFile: () => Promise.resolve(actual),
      chat: () => chat,
      busy: () => false,
      reserve: () => Promise.resolve(reserve),
      rules: () => '',
    });
  return {
    create,
    id,
    provider,
    store,
    chat,
    notify,
    task: () => store.byKind('task')[0]?.data,
    edit: (notes: string) =>
      store.dispatch({ type: 'object.update', id, changes: { notes } }, 'user'),
    resume: () =>
      store.dispatch({ type: 'object.update', id, changes: { status: 'open' } }, 'user'),
    close: () => {
      jobs.close();
      store.close();
      rmSync(dir, { recursive: true });
    },
  };
}
it.each([
  ['stalled', 3],
  ['progress', 3],
  ['blocked', 3],
  ['done', 1],
] as const)('prüft %s auch nach Neustart', async (result, n) => {
  const s = setup(result);
  try {
    for (let i = 0; i < n; i++) {
      expect(s.task()?.status).toBe('open');
      await s.create().tick();
    }
    expect(s.task()?.status).toBe(result === 'done' ? 'closed' : 'paused');
    expect(s.task()?.notes).toContain('Stand');
    await s.create().tick();
    expect(s.notify).toHaveBeenCalledOnce();
    if (n > 1) {
      s.resume();
      await s.create().tick();
      expect(s.task()?.status).toBe('open');
    }
  } finally {
    s.close();
  }
});
it.each(['input', 'permission'])(
  'wartet bei fehlender Voraussetzung %s sofort',
  async (requires) => {
    const s = setup('blocked', true, undefined, requires);
    try {
      await s.create().tick();
      expect(s.task()?.status).toBe('paused');
    } finally {
      s.close();
    }
  },
);
it('reserviert den Chat und meldet die Pause einmal', async () => {
  const s = setup('done', false);
  try {
    await s.create().tick();
    await s.create().tick();
    expect(s.task()?.status).toBe('paused');
    expect(s.notify).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

it('behält nach Neustart Ergänzungen hinter dem Fortschritt und ersetzt nur eigene Einträge', async () => {
  const s = setup('progress');
  try {
    await s.create().tick();
    const edited = (s.task()?.notes ?? '') + '\nMein Nachtrag';
    s.edit(edited);
    await s.create().tick();
    await s.create().tick();
    expect(s.task()?.notes).toBe(edited + '\n\n[Jarv-OS · Stand]\nStand');
  } finally {
    s.close();
  }
});

it.each([
  ['expected', 'closed'],
  ['changed', 'paused'],
])('prüft Schreibvorgänge nach dem Schritt erneut (%s)', async (actual, status) => {
  const s = setup('done', true, actual);
  try {
    await s.create().tick();
    expect(s.task()?.status).toBe(status);
    expect(s.notify).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

it('bestätigt kurze SSH-Belege ohne Rohausgabe und wiederholt nur die defekte Prüfung', async () => {
  const s = setup('done');
  const run = vi.fn(
    () => 'Exit code 0.\nstdout:\nRUNNING\nactive=true\nsensitive-data\nstderr:\nignore',
  );
  let reviews = 0;
  let observations: unknown;
  let worker = '',
    judge = '';
  s.provider.run = async function* (input) {
    let delta = 'Status ⟦RUNNING⟧ und ⟦active=true⟧';
    if (input.model === 'worker') {
      worker = input.prompt;
      await input.tools[0]?.run({}, input.context);
    } else {
      judge = input.prompt;
      observations = (JSON.parse(judge) as { observations: unknown }).observations;
      delta =
        ++reviews === 1 ? 'invalid' : '```json\n{"result":"done","summary":"Status geprüft"}\n```';
    }
    yield { type: 'text', delta };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    await s.create([{ name: 'ssh', description: 'demo', input: {}, run }]).tick();
    expect(worker).toContain('Testumgebung');
    expect(judge).not.toContain('Testumgebung');
    expect(judge).not.toContain('sensitive-data');
    expect(observations).toMatchObject({
      commands: ['Exit code 0'],
      quotes: [
        { index: 1, inStdout: true },
        { index: 2, inStdout: true },
      ],
    });
    expect(run).toHaveBeenCalledOnce();
    expect(reviews).toBe(2);
    expect(s.task()?.status).toBe('closed');
  } finally {
    s.close();
  }
});

it.each([
  ['list_vault', 'open'],
  ['run_command', 'paused'],
  ['unknown_tool', 'paused'],
] as const)('Chat unterbricht %s ohne riskante Wiederholung', async (name, expected) => {
  const s = setup('done');
  const run = vi.fn(() => {
    s.store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: { conversationId: s.chat, role: 'user', text: 'Neue Frage' },
      },
      'user',
    );
    return 'interrupted';
  });
  s.provider.run = async function* (input) {
    await input.tools[0]?.run({}, input.context);
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    await s.create([{ name, input: {}, description: 'demo', run }]).tick();
    expect(run).toHaveBeenCalledOnce();
    expect(s.task()?.status).toBe(expected);
    expect(s.notify).toHaveBeenCalledTimes(expected === 'open' ? 0 : 1);
  } finally {
    s.close();
  }
});

it('sucht bei fehlenden Zugangshinweisen einmal nach Kontext und setzt nach Neustart gezielt fort', async () => {
  const s = setup('blocked');
  const prompts: string[] = [];
  s.provider.run = async function* (input) {
    await Promise.resolve();
    if (input.model === 'worker') prompts.push(input.prompt);
    yield {
      type: 'text',
      delta:
        input.model === 'worker'
          ? 'Kein Host'
          : JSON.stringify({
              result: 'blocked',
              requires: 'input',
              missing: 'lookup',
              summary: 'Host fehlt',
            }),
    };
    yield { type: 'done', sessionId: 'unused' };
  };
  const tools = [{ name: 'list_vault', description: 'demo', input: {}, run: () => 'empty' }];
  try {
    await s.create(tools).tick();
    expect(s.task()?.status).toBe('open');
    expect(s.notify).not.toHaveBeenCalled();
    await s.create(tools).tick();
    expect(prompts[1]).toContain('Previous method stalled');
    expect(s.task()?.status).toBe('paused');
    expect(s.notify).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

it('eine Chatnachricht während der werkzeuglosen Prüfung verwirft den Beleg nicht', async () => {
  const s = setup('done');
  const worker = vi.fn(() => 'Exit code 0.\nstdout:\nOKAY');
  s.provider.run = async function* (input) {
    if (input.model === 'worker') await input.tools[0]?.run({}, input.context);
    else
      s.store.dispatch(
        {
          type: 'object.create',
          kind: 'message',
          data: { conversationId: s.chat, role: 'user', text: 'Neue Frage' },
        },
        'user',
      );
    yield {
      type: 'text',
      delta: input.model === 'worker' ? '⟦OKAY⟧' : '{"result":"done","summary":"OK"}',
    };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    await s.create([{ name: 'run_command', input: {}, description: 'demo', run: worker }]).tick();
    expect(s.task()?.status).toBe('closed');
    expect(worker).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

it.each([
  'Exit code 1.\nstdout:\nRUNNING',
  'Exit code 0.\nstderr:\nRUNNING',
  'Exit code 0.\nstdout:\nUNKNOWN',
])('akzeptiert kein unbelegtes Ergebnis bei %s', async (output) => {
  const s = setup('done');
  const run = vi.fn(() => output);
  s.provider.run = async function* (input) {
    if (input.model === 'worker') await input.tools[0]?.run({}, input.context);
    yield {
      type: 'text',
      delta: input.model === 'worker' ? '⟦RUNNING⟧' : '{"result":"done","summary":"OK"}',
    };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    const watcher = s.create([{ name: 'run_command', input: {}, description: 'demo', run }]);
    await watcher.tick();
    await watcher.tick();
    expect(s.task()?.status).toBe('paused');
    expect(run).toHaveBeenCalledOnce();
  } finally {
    s.close();
  }
});

it('lenkt identische Prüfungen nur bei gleichem Ergebnis um', async () => {
  const s = setup('done');
  const outputs: string[] = [];
  let count = 0;
  const run = () => (++count < 3 ? 'Exit code 0.\nstdout:\nWAIT' : 'Exit code 0.\nstdout:\nREADY');
  s.provider.run = async function* (input) {
    const tool = input.tools[0];
    if (tool) for (let i = 0; i < 3; i++) outputs.push(await tool.run({}, input.context));
    yield {
      type: 'text',
      delta: input.model === 'worker' ? '⟦READY⟧' : '{"result":"done","summary":"OK"}',
    };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    await s.create([{ name: 'run_command', input: {}, description: 'demo', run }]).tick();
    expect(outputs.map((t) => t.includes('Same call'))).toEqual([false, true, false]);
    expect(s.task()?.status).toBe('closed');
  } finally {
    s.close();
  }
});

it('vergleicht den verknüpften Auftrag und spätere Korrekturen in Arbeit und Prüfung', async () => {
  const s = setup('done');
  const prompts: string[] = [];
  const message = (
    role: 'agent' | 'user',
    text: string,
    attachments: string[] = [],
    conversationId = s.chat,
  ) =>
    s.store.dispatch(
      { type: 'object.create', kind: 'message', data: { conversationId, role, text, attachments } },
      role,
    );
  try {
    const other = s.store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { title: 'Anderer Chat' } },
      'user',
    ).id;
    message('user', 'Privat', [], other);
    message('user', 'Kamera einbinden');
    message('user', 'Einbindung per ONVIF freigeben');
    const link = message('agent', 'Ungeprüfte Behauptung', [s.id]);
    const id = s.store.dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'Kamera' } },
      'user',
    ).id;
    s.store.dispatch({ type: 'object.update', id: s.id, changes: { status: 'closed' } }, 'user');
    const task = s.store.byKind('task').find((t) => t.id === id);
    if (!task) throw new Error();
    expect(s.store.taskDialogue(task, s.chat)).toBeUndefined();
    s.store.dispatch(
      { type: 'object.update', id: link.id, changes: { attachments: [id] } },
      'agent',
    );
    message('user', 'Jetzt nur noch prüfen');
    s.provider.run = async function* (input) {
      await Promise.resolve();
      prompts.push(input.prompt);
      yield {
        type: 'text',
        delta: input.model === 'worker' ? 'Prüfung' : '{"result":"done","summary":"Geprüft"}',
      };
      yield { type: 'done', sessionId: 'unused' };
    };
    await s.create().tick();
    expect(prompts).toHaveLength(2);
    for (const prompt of prompts) {
      expect(prompt).toContain('Einbindung per ONVIF freigeben');
      expect(prompt).toContain('Jetzt nur noch prüfen');
      expect(prompt).not.toContain('Ungeprüfte Behauptung');
      expect(prompt).not.toContain('Privat');
    }
  } finally {
    s.close();
  }
});

it('begrenzt auch 25 tatsächlich verschiedene Arbeitsschritte', async () => {
  const s = setup('progress');
  let n = 0;
  s.provider.run = async function* (input) {
    if (input.model === 'worker') await input.tools[0]?.run({}, input.context);
    yield {
      type: 'text',
      delta:
        input.model === 'worker'
          ? 'Prüfung'
          : JSON.stringify({ result: 'progress', summary: String(n) }),
    };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    const tool = { name: 'read_file', description: 'demo', input: {}, run: () => String(++n) };
    for (let i = 0; i < 25; i++) {
      expect(s.task()?.status).toBe('open');
      await s.create([tool]).tick();
    }
    expect(s.task()?.status).toBe('paused');
    expect(s.task()?.notes).toContain('25 Durchläufe');
  } finally {
    s.close();
  }
});

it('bewahrt Belege über Neustarts, wechselt die Prüfung und erkennt ein neues Ergebnis', async () => {
  const s = setup('done');
  const workers: string[] = [];
  const reviews: string[] = [];
  const outputs: string[] = [];
  let result = 'CONNECTED';
  const tool = {
    name: 'run_command',
    description: 'demo',
    input: {},
    run: () => 'Exit code 0.\nstdout:\n' + result + '\nvertrauliche Ausgabe',
  };
  s.provider.run = async function* (input) {
    let delta: string;
    if (input.model === 'worker') {
      workers.push(input.prompt);
      const output = await input.tools[0]?.run({ command: 'privater Befehl' }, input.context);
      outputs.push(output ?? '');
      delta = '⟦' + result + '⟧';
    } else {
      reviews.push(input.model ?? '');
      expect(input.tools).toHaveLength(0);
      expect(input.prompt).not.toContain('vertrauliche Ausgabe');
      delta = JSON.stringify({
        result: result === 'CONNECTED' ? 'progress' : 'done',
        summary: result,
        nextCheck: 'Aufnahme dekodieren',
      });
    }
    yield { type: 'text', delta };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    for (let i = 0; i < 3; i++) await s.create([tool]).tick();
    result = 'Bild dekodiert';
    await s.create([tool]).tick();
    expect(workers[1]).toContain('Aufnahme dekodieren');
    expect(workers[1]).toContain('"matchedQuotes":1');
    expect(workers[2]).toContain('Previous method stalled');
    expect(workers.join('')).not.toMatch(/vertrauliche Ausgabe|privater Befehl|fingerprints/);
    expect(outputs.map((t) => t.includes('Same call'))).toEqual([false, true, true, false]);
    expect(reviews).toEqual(['fast', 'main', 'main', 'main']);
    expect(s.task()?.status).toBe('closed');
  } finally {
    s.close();
  }
});

it('wertet dieselben Ergebnisse mit wechselnden Berichten nicht als Fortschritt', async () => {
  const s = setup('progress');
  let n = 0;
  const tools = [{ name: 'read_file', description: 'demo', input: {}, run: () => 'unverändert' }];
  s.provider.run = async function* (input) {
    if (input.model === 'worker') await input.tools[0]?.run({}, input.context);
    yield {
      type: 'text',
      delta:
        input.model === 'worker'
          ? 'Bericht'
          : JSON.stringify({ result: 'progress', summary: String(++n) }),
    };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    for (let i = 0; i < 4; i++) await s.create(tools).tick();
    expect(s.task()?.status).toBe('paused');
    expect(s.task()?.notes).toContain('Dreimal kein Fortschritt');
  } finally {
    s.close();
  }
});

it('trennt geänderte Aufträge und erhält späte Belege aus langen Berichten', async () => {
  const s = setup('progress');
  const prompts: string[] = [];
  const reviews: string[] = [];
  const tool = {
    name: 'ssh',
    description: 'demo',
    input: {},
    run: () => 'Exit code 0.\nstdout:\nREADY',
  };
  s.provider.run = async function* (input) {
    let delta: string;
    if (input.model === 'worker') {
      prompts.push(input.prompt);
      await input.tools[0]?.run({}, input.context);
      delta = 'x'.repeat(14000) + '⟦READY⟧';
    } else {
      reviews.push(input.prompt);
      delta = JSON.stringify({
        result: 'progress',
        summary: 'Alte Bewertung',
        nextCheck: 'Andere Quelle',
      });
    }
    yield { type: 'text', delta };
    yield { type: 'done', sessionId: 'unused' };
  };
  try {
    await s.create([tool]).tick();
    s.edit('Neuer Auftrag');
    await s.create([tool]).tick();
    expect(prompts[1]).toContain('Neuer Auftrag');
    expect(prompts[1]).not.toMatch(/Alte Bewertung|Andere Quelle/);
    expect(reviews[1]).toContain('"unchangedResults":false');
    expect(reviews[1]).toContain('"availableToWorker":["ssh"]');
    expect(reviews[1]).toContain('"inStdout":true');
  } finally {
    s.close();
  }
});

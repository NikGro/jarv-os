import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { Knowledge } from '../knowledge.js';
import { Store } from '../store.js';
import { ChatService } from './chat.js';
import type { AgentOutput, AgentProvider, AgentRunInput } from './provider.js';
import { createTools } from './tools.js';

/** Ein Anbieter, der vorgegebene Ausgaben liefert und dabei Werkzeuge aufrufen kann. */
class ScriptedProvider implements AgentProvider {
  readonly runs: AgentRunInput[] = [];
  constructor(private readonly script: (input: AgentRunInput) => AgentOutput[]) {}

  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    this.runs.push(input);
    for (const output of this.script(input)) {
      await Promise.resolve();
      yield output;
    }
  }
}

function setup(script: (input: AgentRunInput) => AgentOutput[]) {
  const store = new Store(':memory:');
  const knowledge = new Knowledge(join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'wissen'));
  const provider = new ScriptedProvider(script);
  const chat = new ChatService({
    store,
    knowledge,
    provider,
    tools: createTools(store, knowledge),
    flushIntervalMs: 0,
  });
  const conversationId = chat.ensureConversation();
  const send = async (text: string) => {
    store.dispatch(
      { type: 'object.create', kind: 'message', data: { conversationId, role: 'user', text } },
      'user',
    );
    await chat.idle();
  };
  const messages = () =>
    Object.values(store.objects)
      .filter((o): o is JarvObject<'message'> => o.kind === 'message')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => m.data);
  return { store, knowledge, provider, chat, conversationId, send, messages };
}

describe('ChatService', () => {
  it('beantwortet Nachrichten live und merkt sich die Sitzung', async () => {
    const { send, messages, store, conversationId, provider } = setup(() => [
      { type: 'text', delta: 'Hal' },
      { type: 'text', delta: 'lo!' },
      { type: 'done', sessionId: 'sitzung-1' },
    ]);
    await send('Hi');
    expect(messages()).toMatchObject([
      { role: 'user', text: 'Hi' },
      { role: 'agent', text: 'Hallo!', status: 'done', error: null },
    ]);
    expect(store.get(conversationId)?.data).toMatchObject({ sessionId: 'sitzung-1' });

    await send('Und weiter?');
    expect(provider.runs[1]?.sessionId).toBe('sitzung-1');
  });

  it('gibt dem Agenten Werkzeuge, die echte Objekte anlegen', async () => {
    const { send, store, knowledge } = setup((input) => {
      const createTask = input.tools.find((t) => t.name === 'create_task');
      const remember = input.tools.find((t) => t.name === 'write_user_memory');
      void createTask?.run({ title: 'Zählerstand melden', assignee: 'agent' });
      void remember?.run({ content: 'Wohnt zur Miete.' });
      return [{ type: 'done', sessionId: 's' }];
    });
    await send('Erinner mich an den Zählerstand');
    const task = Object.values(store.objects).find((o) => o.kind === 'task');
    expect(task?.data).toMatchObject({ title: 'Zählerstand melden', assignee: 'agent' });
    expect(knowledge.read('user')).toBe('Wohnt zur Miete.');
  });

  it('meldet fehlenden Zugang als eigenen Fehler', async () => {
    const { send, messages } = setup(() => [
      { type: 'error', reason: 'not_connected', detail: 'authentication_failed' },
    ]);
    await send('Hallo?');
    expect(messages()[1]).toMatchObject({ role: 'agent', status: 'error', error: 'not_connected' });
  });

  it('beantwortet mehrere Nachrichten nacheinander statt gleichzeitig', async () => {
    const { store, chat, conversationId, provider, messages } = setup((input) => [
      { type: 'text', delta: `Antwort auf ${input.prompt}` },
      { type: 'done', sessionId: 's' },
    ]);
    for (const text of ['eins', 'zwei']) {
      store.dispatch(
        { type: 'object.create', kind: 'message', data: { conversationId, role: 'user', text } },
        'user',
      );
    }
    await chat.idle();
    expect(provider.runs.map((r) => r.prompt)).toEqual(['eins', 'zwei']);
    expect(
      messages()
        .filter((m) => m.role === 'agent')
        .map((m) => m.text),
    ).toEqual(['Antwort auf eins', 'Antwort auf zwei']);
  });
});

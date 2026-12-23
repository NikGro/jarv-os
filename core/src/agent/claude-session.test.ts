import { query } from '@anthropic-ai/claude-agent-sdk';
import { DEFAULT_MODELS } from '@jarvos/schema';
import { beforeEach, expect, it, vi } from 'vitest';
import { Meter } from '../consumption.js';
import { ClaudeProvider } from './claude.js';
import { backgroundContext, SITUATION_TITLE, type Situation } from './provider.js';

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  createSdkMcpServer: vi.fn(() => ({})),
  tool: vi.fn(),
  query: vi.fn(),
}));

const done = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  session_id: 's1',
  modelUsage: {},
};
const compacted = { type: 'system', subtype: 'compact_boundary' };

/** Die Nachricht, die das SDK bei einem Lauf mit diesem Stand der Umgebung bekommt. */
async function promptOf(
  provider: ClaudeProvider,
  sessionId: string | null,
  situation: Situation,
  messages: object[] = [done],
): Promise<string> {
  vi.mocked(query).mockImplementationOnce(
    () => messages.values() as unknown as ReturnType<typeof query>,
  );
  const signal = new AbortController().signal;
  for await (const _ of provider.run({
    prompt: 'Hallo',
    systemPrompt: 'fest',
    situation,
    sessionId,
    purpose: 'chat',
    tools: [],
    context: backgroundContext('c', signal),
  }));
  return vi.mocked(query).mock.lastCall?.[0].prompt as string;
}

let provider: ClaudeProvider;
beforeEach(() => {
  provider = new ClaudeProvider({
    workDir: '/tmp',
    configDir: '/tmp',
    credentials: { token: () => 't', report: vi.fn(), limit: vi.fn() },
    meter: new Meter(':memory:'),
    models: () => DEFAULT_MODELS,
  });
});

it('schickt einer Sitzung vom Stand der Umgebung nur, was sich geändert hat', async () => {
  const first = await promptOf(provider, null, { Projekte: 'Umzug', Zeit: '10:00' });
  expect(first).toBe(`${SITUATION_TITLE}\nProjekte:\nUmzug\nZeit:\n10:00\n[Message]\nHallo`);
  const second = await promptOf(provider, 's1', { Projekte: 'Umzug', Zeit: '10:05' });
  expect(second).toBe(`${SITUATION_TITLE}\nZeit:\n10:05\n[Message]\nHallo`);
  expect(await promptOf(provider, 'andere', { Projekte: 'Umzug', Zeit: '10:05' })).toContain(
    'Umzug',
  );
});

it('schickt nach dem Verdichten wieder den ganzen Stand', async () => {
  const situation = { Projekte: 'Umzug' };
  await promptOf(provider, null, situation, [compacted, done]);
  expect(await promptOf(provider, 's1', situation)).toContain('Umzug');
});

it('schickt nach einem abgebrochenen Lauf wieder den ganzen Stand', async () => {
  const situation = { Projekte: 'Umzug' };
  await promptOf(provider, null, situation);
  await promptOf(provider, 's1', situation, []);
  expect(await promptOf(provider, 's1', situation)).toContain('Umzug');
});

it('schiebt Nachrichten in die laufende Arbeit und misst den Verbrauch je Zweck', async () => {
  const usage = (inputTokens: number) => ({
    'claude-opus-5-5': {
      inputTokens,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      outputTokens: 1,
    },
  });
  const seen: unknown[] = [];
  const meter = new Meter(':memory:');
  provider = new ClaudeProvider({
    workDir: '/tmp',
    configDir: '/tmp',
    credentials: { token: () => 't', report: vi.fn(), limit: vi.fn() },
    meter,
    models: () => DEFAULT_MODELS,
  });
  let push: (text: string) => void = () => undefined;
  let open = 0;
  // So verhält sich Claude Code: Eingeschobenes nach der Antwort ergibt ein zweites Ergebnis.
  vi.mocked(query).mockImplementationOnce(({ prompt }) => {
    const input = (
      prompt as { [Symbol.asyncIterator](): AsyncIterator<{ message: { content: string } }, null> }
    )[Symbol.asyncIterator]();
    return (async function* () {
      seen.push((await input.next()).value?.message.content);
      open += 1;
      push('Noch etwas');
      yield { ...done, modelUsage: usage(10) };
      seen.push((await input.next()).value?.message.content);
      yield {
        type: 'stream_event',
        parent_tool_use_id: null,
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Klar' } },
      };
      yield { ...done, modelUsage: usage(25) };
      yield { type: 'system', subtype: 'session_state_changed', state: 'idle' };
      seen.push((await input.next()).done);
    })() as unknown as ReturnType<typeof query>;
  });
  const signal = new AbortController().signal;
  const outputs: string[] = [];
  for await (const output of provider.run({
    prompt: 'Hallo',
    systemPrompt: 'fest',
    sessionId: null,
    purpose: 'chat',
    tools: [],
    context: backgroundContext('c', signal),
    insertions: {
      listen: (listener) => {
        push = listener;
      },
      accept: () => {
        if (!open) return false;
        open -= 1;
        outputs.push('angenommen');
        return true;
      },
    },
  }))
    outputs.push(output.type);
  expect(seen).toEqual(['Hallo', 'Noch etwas', true]);
  expect(outputs).toEqual(['angenommen', 'text', 'done']);
  expect(meter.read(1)).toMatchObject([
    { purpose: 'chat', model: 'claude-opus-5-5', input: 25, output: 1 },
  ]);
});

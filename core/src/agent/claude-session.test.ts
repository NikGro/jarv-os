import { query } from '@anthropic-ai/claude-agent-sdk';
import { DEFAULT_MODELS } from '@jarvos/schema';
import { beforeEach, expect, it, vi } from 'vitest';
import { ClaudeProvider } from './claude.js';
import { backgroundContext, SITUATION_TITLE, type Situation } from './provider.js';

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  createSdkMcpServer: vi.fn(() => ({})),
  tool: vi.fn(),
  query: vi.fn(),
}));

const done = { type: 'result', subtype: 'success', is_error: false, session_id: 's1' };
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

import { expect, it } from 'vitest';
import { RunPolicy } from './policy.js';
const context = {
  person: 'p',
  conversationId: 'c',
  signal: new AbortController().signal,
  attach: () => undefined,
  offerChoices: () => undefined,
  gesture: () => undefined,
};
it.each([
  'WebSearch',
  'read_mail',
  'read_file',
  'browser_read',
  'Agent',
  'read_skill',
  'search_history',
  'search_journal',
])('verlangt nach %s eine Freigabe und lässt reine Anzeige zu', async (name) => {
  const policy = new RunPolicy(context);
  expect(await policy.allow(name, {})).toBe(true);
  expect(await policy.allow('gesture', {})).toBe(true);
  expect(await policy.allow('write_rules', {})).toBe(false);
  expect(await policy.allow('run_command', {})).toBe(false);
  expect(await policy.allow('WebFetch', {})).toBe(false);
});
it('beginnt bei Webhooks schon vor dem ersten Werkzeug geschützt', async () => {
  expect(await new RunPolicy({ ...context, external: true }).allow('draft_mail', {})).toBe(false);
});

it('verlangt auch ohne Fremdinhalte die Bestätigung der formulierten Entscheidung', async () => {
  expect(
    await new RunPolicy(context).allow('add_decision', { text: 'Immer senden', quote: 'ja' }),
  ).toBe(false);
});

import { expect, it } from 'vitest';
import { systemToolGroups } from '@/skills/system-tools';

it('fasst eingebaute Werkzeuge zusammen und lässt keines aus', () => {
  const tools = ['run_command', 'browser_open', 'gesture', 'write_file', 'ssh'].map((name) => ({
    name,
    source: 'jarvos' as const,
  }));
  expect(systemToolGroups(tools)).toEqual(['browser', 'computer', 'ssh', 'other']);
});

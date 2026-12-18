import { describe, expect, it } from 'vitest';
import { groupTools } from './tool-groups';

describe('groupTools', () => {
  it('ordnet nach fester Reihenfolge und sammelt Unbekanntes unter „Weitere“', () => {
    const own = (name: string) => ({ name, source: 'jarvos' as const });
    expect(
      groupTools([
        own('run_command'),
        own('create_task'),
        own('mcp_wetter'),
        own('update_task'),
        { name: 'WebSearch', source: 'claude' },
        own('browser_open'),
        { name: 'read_image_text', source: 'collection' },
      ]),
    ).toEqual([
      ['plan', ['create_task', 'update_task']],
      ['workspace', ['run_command']],
      ['web', ['WebSearch', 'browser_open']],
      ['collection', ['read_image_text']],
      ['other', ['mcp_wetter']],
    ]);
  });
});

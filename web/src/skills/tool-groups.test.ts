import { describe, expect, it } from 'vitest';
import { groupTools } from './tool-groups';

describe('groupTools', () => {
  it('ordnet nach fester Reihenfolge und sammelt Unbekanntes unter „Weitere“', () => {
    expect(groupTools(['run_command', 'create_task', 'mcp_wetter', 'update_task'])).toEqual([
      ['plan', ['create_task', 'update_task']],
      ['workspace', ['run_command']],
      ['other', ['mcp_wetter']],
    ]);
  });
});

import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { announcementsOf, isFresh, previewText } from './announcements.js';

function message(id: string, at: string, announce: boolean): JarvObject<'message'> {
  return {
    id,
    kind: 'message',
    rev: 1,
    createdAt: at,
    updatedAt: at,
    data: {
      conversationId: 'c',
      role: 'agent',
      text: id,
      event: null,
      status: 'done',
      error: null,
      tools: [],
      attachments: [],
      choices: [],
      phase: null,
      gestures: [],
      announce,
      learned: [],
      resumed: false,
    },
  };
}

describe('Jarv meldet sich', () => {
  it('nimmt nur gemeldete Antworten, die neuesten zuerst', () => {
    const objects: ObjectMap = {
      a: message('a', '2026-12-16T10:00:00Z', true),
      b: message('b', '2026-12-16T11:00:00Z', false),
      c: message('c', '2026-12-16T12:00:00Z', true),
    };
    expect(announcementsOf(objects).map((m) => m.id)).toEqual(['c', 'a']);
  });

  it('meldet nur frische Antworten', () => {
    const m = message('a', '2026-12-16T10:00:00Z', true);
    expect(isFresh(m, new Date('2026-12-16T10:01:00Z'))).toBe(true);
    expect(isFresh(m, new Date('2026-12-16T10:05:00Z'))).toBe(false);
  });

  it('kürzt Markdown zu schlichtem Text', () => {
    expect(previewText('## Dein Tag\n\n- **Zahnarzt** um 9\n\n```\ncode\n```')).toBe(
      'Dein Tag - Zahnarzt um 9',
    );
    expect(previewText('x'.repeat(300))).toHaveLength(240);
  });
});

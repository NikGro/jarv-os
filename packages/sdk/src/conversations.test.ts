import type { ObjectData, ObjectMap } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { mainConversation, summarizeConversations, type Conversation } from './conversations.js';

function conversation(
  id: string,
  createdAt: string,
  data: Partial<ObjectData<'conversation'>> = {},
): Conversation {
  return {
    id,
    kind: 'conversation',
    rev: 1,
    createdAt,
    updatedAt: createdAt,
    data: {
      title: id,
      kind: 'sub',
      brief: '',
      suggested: false,
      channel: 'web',
      sessionId: null,
      owner: 'anna',
      ...data,
    },
  };
}

describe('Gespräche', () => {
  it('zeigt den Hauptchat zuerst und Vorschläge des Agenten gar nicht', () => {
    const objects: ObjectMap = {
      main: conversation('main', '2026-12-01T10:00:00Z', { kind: 'main' }),
      old: conversation('old', '2026-12-10T10:00:00Z'),
      new: conversation('new', '2026-12-12T10:00:00Z'),
      idea: conversation('idea', '2026-12-13T10:00:00Z', { suggested: true }),
    };
    expect(summarizeConversations(objects).map((s) => s.conversation.id)).toEqual([
      'main',
      'new',
      'old',
    ]);
    expect(mainConversation(objects)?.id).toBe('main');
  });
});

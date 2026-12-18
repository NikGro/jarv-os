import { MessageData, type AgendaItem, type ObjectData, type ObjectMap } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import {
  agendaDone,
  hatchingOf,
  mainConversation,
  summarizeConversations,
  type Conversation,
  type Message,
} from './conversations.js';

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
      kind: 'project',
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

function hatching(agenda: AgendaItem[]): Message {
  return {
    id: 'h',
    kind: 'message',
    rev: 1,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    data: MessageData.parse({
      conversationId: 'main',
      role: 'event',
      text: 'brief',
      event: { source: 'hatching', title: '', agenda },
    }),
  };
}

describe('Hatching', () => {
  it('ist vorbei, sobald alle Punkte abgehakt sind', () => {
    const open = hatching([
      { topic: 'address', done: true },
      { topic: 'life', done: false },
    ]);
    expect(hatchingOf({ h: open }, 'main')?.id).toBe('h');
    expect(agendaDone(open)).toBe(false);
    expect(
      agendaDone(
        hatching([
          { topic: 'address', done: true },
          { topic: 'life', done: true },
        ]),
      ),
    ).toBe(true);
    expect(agendaDone(hatching([]))).toBe(false);
  });
});

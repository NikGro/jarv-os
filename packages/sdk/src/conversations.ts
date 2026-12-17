import type { Action, JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from './client.js';

export type Conversation = JarvObject<'conversation'>;
export type Message = JarvObject<'message'>;

export interface ConversationSummary {
  conversation: Conversation;
  /** Zeitpunkt der letzten Nachricht, sonst der Anlage. */
  lastActivity: string;
  messageCount: number;
  busy: boolean;
}

/** Alle Gespräche, zuletzt aktive zuerst. */
export function summarizeConversations(objects: ObjectMap): ConversationSummary[] {
  const stats = new Map<string, { last: string; count: number; busy: boolean }>();
  for (const message of objectsOfKind(objects, 'message')) {
    const entry = stats.get(message.data.conversationId) ?? { last: '', count: 0, busy: false };
    entry.count += 1;
    if (message.createdAt > entry.last) entry.last = message.createdAt;
    if (message.data.status === 'streaming') entry.busy = true;
    stats.set(message.data.conversationId, entry);
  }
  return objectsOfKind(objects, 'conversation')
    .map((conversation) => {
      const entry = stats.get(conversation.id);
      return {
        conversation,
        lastActivity: entry?.last ?? conversation.createdAt,
        messageCount: entry?.count ?? 0,
        busy: entry?.busy ?? false,
      };
    })
    .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
}

export function messagesOf(objects: ObjectMap, conversationId: string): Message[] {
  return objectsOfKind(objects, 'message').filter((m) => m.data.conversationId === conversationId);
}

export function sendAction(conversationId: string, text: string): Action {
  return {
    type: 'object.create',
    kind: 'message',
    data: { conversationId, role: 'user', text },
  };
}

export const newConversationAction: Action = {
  type: 'object.create',
  kind: 'conversation',
  data: {},
};

import type { Action, ClientObject, ClientObjectMap } from '@jarvos/schema';
import { objectsOfKind } from './client.js';

export type Conversation = ClientObject<'conversation'>;
export type Message = ClientObject<'message'>;

export interface ConversationSummary {
  conversation: Conversation;
  /** Zeitpunkt der letzten Nachricht, sonst der Anlage. */
  lastActivity: string;
  messageCount: number;
  busy: boolean;
}

/**
 * Die Gespräche zum Anzeigen: der Hauptchat zuerst, dann die Projekte, zuletzt aktive
 * zuerst. Vorschläge des Agenten erscheinen erst, wenn die Person sie annimmt.
 */
export function summarizeConversations(objects: ClientObjectMap): ConversationSummary[] {
  const stats = new Map<string, { last: string; count: number; busy: boolean }>();
  for (const message of objectsOfKind(objects, 'message')) {
    const entry = stats.get(message.data.conversationId) ?? { last: '', count: 0, busy: false };
    entry.count += 1;
    if (message.createdAt > entry.last) entry.last = message.createdAt;
    if (message.data.status === 'streaming') entry.busy = true;
    stats.set(message.data.conversationId, entry);
  }
  return objectsOfKind(objects, 'conversation')
    .filter((conversation) => !conversation.data.suggested)
    .map((conversation) => {
      const entry = stats.get(conversation.id);
      return {
        conversation,
        lastActivity: entry?.last ?? conversation.createdAt,
        messageCount: entry?.count ?? 0,
        busy: entry?.busy ?? false,
      };
    })
    .sort(
      (a, b) =>
        Number(b.conversation.data.kind === 'main') - Number(a.conversation.data.kind === 'main') ||
        b.lastActivity.localeCompare(a.lastActivity),
    );
}

/** Der Hauptchat der angemeldeten Person; der Core legt ihn für jedes Konto an. */
export function mainConversation(objects: ClientObjectMap): Conversation | undefined {
  return objectsOfKind(objects, 'conversation').find((c) => c.data.kind === 'main');
}

export function messagesOf(objects: ClientObjectMap, conversationId: string): Message[] {
  return objectsOfKind(objects, 'message').filter((m) => m.data.conversationId === conversationId);
}

/** Das Hatching in einem Gespräch: das Ereignis, mit dem der Agent es eröffnet hat. */
export function hatchingOf(objects: ClientObjectMap, conversationId: string): Message | undefined {
  return messagesOf(objects, conversationId).find((m) => m.data.event?.source === 'hatching');
}

/** Ob alle Punkte eines Ereignisses abgehakt sind; ohne Punkte ist nichts abzuarbeiten. */
export function agendaDone(message: Message): boolean {
  const agenda = message.data.event?.agenda ?? [];
  return agenda.length > 0 && agenda.every((item) => item.done);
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

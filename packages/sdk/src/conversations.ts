import type { ChatContext, Action, JarvObject, ObjectMap } from '@jarvos/schema';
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

/**
 * Die Gespräche zum Anzeigen: der Hauptchat zuerst, dann die Projekte, zuletzt aktive
 * zuerst. Vorschläge des Agenten erscheinen erst, wenn die Person sie annimmt.
 */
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
export function mainConversation(objects: ObjectMap): Conversation | undefined {
  return objectsOfKind(objects, 'conversation').find((c) => c.data.kind === 'main');
}

export function messagesOf(objects: ObjectMap, conversationId: string): Message[] {
  return Object.values(objects)
    .filter(
      (m): m is Message =>
        m.kind === 'message' && (m as Message).data.conversationId === conversationId,
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Was die Person geschrieben hat, während der Agent noch arbeitet, in seiner Reihenfolge. */
export function waitingMessagesOf(
  objects: ObjectMap,
  conversationId: string,
): JarvObject<'waiting_message'>[] {
  return objectsOfKind(objects, 'waiting_message').filter(
    (m) => m.data.conversationId === conversationId,
  );
}

/** Eine Rückfrage oder ein Formular, auf das der Agent noch eine Antwort braucht. */
export type OpenRequest = JarvObject<'approval'> | JarvObject<'secret_request'>;

export function isOpenRequest(object: JarvObject | undefined): object is OpenRequest {
  return (
    (object?.kind === 'approval' || object?.kind === 'secret_request') &&
    (object as OpenRequest).data.state === 'pending'
  );
}

export function openRequestsOf(objects: ObjectMap, conversationId: string): OpenRequest[] {
  return Object.values(objects)
    .filter(isOpenRequest)
    .filter(({ data }) => data.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Das Hatching in einem Gespräch: das Ereignis, mit dem der Agent es eröffnet hat. */
export function hatchingOf(objects: ObjectMap, conversationId: string): Message | undefined {
  return messagesOf(objects, conversationId).find((m) => m.data.event?.source === 'hatching');
}

/** Ob alle Punkte eines Ereignisses abgehakt sind; ohne Punkte ist nichts abzuarbeiten. */
export function agendaDone(message: Message): boolean {
  const agenda = message.data.event?.agenda ?? [];
  return agenda.length > 0 && agenda.every((item) => item.done);
}

export function sendAction(conversationId: string, text: string, context?: ChatContext): Action {
  return {
    type: 'object.create',
    kind: 'message',
    data: { conversationId, role: 'user', text, ...(context ? { context } : {}) },
  };
}

export const newConversationAction: Action = {
  type: 'object.create',
  kind: 'conversation',
  data: {},
};

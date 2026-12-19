import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { messagesOf, summarizeConversations } from '@jarvos/sdk';

/** Nach so vielen Tagen ohne Nachricht gilt ein Projekt als liegengeblieben. */
export const PROJECT_IDLE_DAYS = 7;
/** So viele Nachrichten aus dem Chat sieht der Agent in einem Projekt. */
export const MAIN_CONTEXT_MESSAGES = 8;
/** So lang darf eine Nachricht im Auszug aus dem Chat sein. */
const EXCERPT_CHARS = 400;

export interface ProjectSummary {
  id: string;
  title: string;
  brief: string;
  /** Zeitpunkt der letzten Nachricht, sonst der Anlage. */
  lastActivity: string;
  messageCount: number;
}

/** Die Projekte einer Person, zuletzt aktive zuerst; Vorschläge zählen erst nach dem Annehmen. */
export function projectsOf(objects: ObjectMap, owner: string | null): ProjectSummary[] {
  return summarizeConversations(objects)
    .filter(({ conversation }) => conversation.data.kind === 'project')
    .filter(({ conversation }) => conversation.data.owner === owner)
    .map(({ conversation, lastActivity, messageCount }) => ({
      id: conversation.id,
      title: conversation.data.title,
      brief: conversation.data.brief,
      lastActivity,
      messageCount,
    }));
}

/** Projekte, in denen seit {@link PROJECT_IDLE_DAYS} Tagen niemand mehr geschrieben hat. */
export function idleProjects(objects: ObjectMap, owner: string | null, now: Date) {
  const limit = now.getTime() - PROJECT_IDLE_DAYS * 24 * 60 * 60 * 1000;
  return projectsOf(objects, owner).filter(
    (project) => project.messageCount > 0 && Date.parse(project.lastActivity) < limit,
  );
}

/** Die letzten Nachrichten aus dem Chat einer Person, gekürzt, als Zeilen für den Agenten. */
export function mainChatExcerpt(objects: ObjectMap, owner: string | null): string[] {
  const main = Object.values(objects).find(
    (o): o is JarvObject<'conversation'> =>
      o.kind === 'conversation' &&
      (o as JarvObject<'conversation'>).data.kind === 'main' &&
      (o as JarvObject<'conversation'>).data.owner === owner,
  );
  if (!main) return [];
  return messagesOf(objects, main.id)
    .filter((m) => m.data.role !== 'event' && m.data.status !== 'streaming' && m.data.text)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-MAIN_CONTEXT_MESSAGES)
    .map((m) => {
      const text = m.data.text.replace(/\s+/g, ' ').trim();
      const short = text.length > EXCERPT_CHARS ? `${text.slice(0, EXCERPT_CHARS)}…` : text;
      return `- ${m.createdAt.slice(0, 16).replace('T', ' ')} ${m.data.role === 'user' ? 'user' : 'you'}: ${short}`;
    });
}

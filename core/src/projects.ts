import type { JarvObject } from '@jarvos/schema';
import type { Store } from './store.js';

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
export function projectsOf(store: Store, owner: string | null): ProjectSummary[] {
  return store
    .byKind('conversation')
    .filter(({ data }) => data.kind === 'project' && data.owner === owner && !data.suggested)
    .map(({ id, createdAt, data: { title, brief } }) => {
      const { count, latest } = store.messageStats(id);
      return { id, title, brief, lastActivity: latest ?? createdAt, messageCount: count };
    })
    .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
}

/** Projekte, in denen seit {@link PROJECT_IDLE_DAYS} Tagen niemand mehr geschrieben hat. */
export function idleProjects(store: Store, owner: string | null, now: Date) {
  const limit = now.getTime() - PROJECT_IDLE_DAYS * 24 * 60 * 60 * 1000;
  return projectsOf(store, owner).filter(
    (project) => project.messageCount > 0 && Date.parse(project.lastActivity) < limit,
  );
}

/** Die letzten Nachrichten aus dem Chat einer Person, gekürzt, als Zeilen für den Agenten. */
export function mainChatExcerpt(
  store: Store,
  main: JarvObject<'conversation'> | undefined,
): string[] {
  if (!main) return [];
  return store.recentChatMessages(main.id, MAIN_CONTEXT_MESSAGES).map((m) => {
    const text = m.data.text.replace(/\s+/g, ' ').trim();
    const short = text.length > EXCERPT_CHARS ? `${text.slice(0, EXCERPT_CHARS)}…` : text;
    return `- ${m.createdAt.slice(0, 16).replace('T', ' ')} ${m.data.role === 'user' ? 'user' : 'you'}: ${short}`;
  });
}

import { createHash } from 'node:crypto';
import type { News, Reminder, TasksService } from './types.js';

/** So viele offene Erinnerungen merkt sich das Abholen höchstens. */
const KNOWN_LIMIT = 500;

/** Eine kurze, feste Marke je Erinnerung, damit der Stand klein bleibt. */
const mark = (id: string) => createHash('sha256').update(id).digest('base64url').slice(0, 12);

function reminderLine({ title, due, list }: Reminder): string {
  return `New reminder: "${title}"${due ? ` due ${due}` : ''}${list ? ` (list ${list})` : ''}`;
}

/**
 * Was unter den offenen Erinnerungen neu ist, gemessen an den Marken vom letzten Abholen.
 * Die Anbieter kennen dafür keine gemeinsame Änderungsabfrage, die Liste aber schon.
 */
export function reminderNews(reminders: readonly Reminder[], cursor: string | null): News {
  const known = new Set(cursor?.split(',') ?? []);
  const lines = cursor
    ? reminders.filter((reminder) => !known.has(mark(reminder.id))).map(reminderLine)
    : [];
  const next = reminders.slice(0, KNOWN_LIMIT).map((reminder) => mark(reminder.id));
  return { lines, cursor: next.join(',') };
}

/** Ergänzt einen Erinnerungsdienst um das Abholen von Neuem. */
export function withReminderNews(service: Omit<TasksService, 'news'>): TasksService {
  return { ...service, news: async (cursor) => reminderNews(await service.list(), cursor) };
}

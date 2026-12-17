import type { JarvObject, NotificationSource } from '@jarvos/schema';
import type { Store } from './store.js';
import { inQuietHours } from './time.js';

/** So viele Benachrichtigungen bleiben; ältere verschwinden. */
export const NOTIFICATION_LIMIT = 200;
const BODY_LENGTH = 240;

/** Macht aus einer Markdown-Antwort einen kurzen Text für die Benachrichtigung. */
export function notificationBody(markdown: string): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > BODY_LENGTH ? `${text.slice(0, BODY_LENGTH - 1).trimEnd()}…` : text;
}

export interface NotifyInput {
  title: string;
  body: string;
  source: NotificationSource;
  conversationId?: string | null;
  urgent?: boolean;
}

/**
 * Legt Benachrichtigungen als Objekte an. So erscheinen sie live auf allen Geräten, und
 * jedes Gerät entscheidet selbst, wie es sie zeigt (Glocke, Browser, App).
 */
export class Notifications {
  constructor(
    private readonly store: Store,
    private readonly timeZone: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  notify({ title, body, source, conversationId = null, urgent = false }: NotifyInput): string {
    const settings = Object.values(this.store.objects).find(
      (o): o is JarvObject<'settings'> => o.kind === 'settings',
    );
    const quiet =
      !urgent && inQuietHours(this.now(), this.timeZone(), settings?.data.quietHours ?? null);
    const id = this.store.dispatch(
      {
        type: 'object.create',
        kind: 'notification',
        data: { title, body: notificationBody(body), source, conversationId, urgent, quiet },
      },
      'system',
    ).id;
    this.#prune();
    return id;
  }

  /** Markiert die genannten (oder alle) ungelesenen Benachrichtigungen als gelesen. */
  markRead(ids?: readonly string[]): void {
    const wanted = ids ? new Set(ids) : null;
    const readAt = this.now().toISOString();
    for (const o of this.#all()) {
      if (o.data.readAt !== null || (wanted && !wanted.has(o.id))) continue;
      this.store.dispatch({ type: 'object.update', id: o.id, changes: { readAt } }, 'user');
    }
  }

  #all(): JarvObject<'notification'>[] {
    return Object.values(this.store.objects).filter(
      (o): o is JarvObject<'notification'> => o.kind === 'notification',
    );
  }

  #prune(): void {
    const all = this.#all().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const old of all.slice(0, Math.max(all.length - NOTIFICATION_LIMIT, 0))) {
      this.store.dispatch({ type: 'object.delete', id: old.id }, 'system');
    }
  }
}

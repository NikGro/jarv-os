import type { Store } from './store.js';

/**
 * Jarv meldet sich: Hat eine proaktive Antwort etwas zu sagen, zeigen die Geräte sie als
 * Mitteilung. Wann es still sein soll, regelt das Gerät selbst (Fokus, Schlafmodus).
 */
export function announceReply(store: Store, messageId: string): boolean {
  if (!store.get(messageId)) return false;
  store.dispatch({ type: 'object.update', id: messageId, changes: { announce: true } }, 'system');
  return true;
}

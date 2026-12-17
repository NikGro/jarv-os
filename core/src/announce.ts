import type { JarvObject } from '@jarvos/schema';
import type { Store } from './store.js';
import { inQuietHours } from './time.js';

/**
 * Jarv meldet sich: Hat eine proaktive Antwort etwas zu sagen, sollen die Geräte sie als
 * Mitteilung zeigen. In den Ruhezeiten bleibt sie still im Chat stehen.
 */
export function announceReply(
  store: Store,
  messageId: string,
  timeZone: string,
  now: Date = new Date(),
): boolean {
  const settings = Object.values(store.objects).find(
    (o): o is JarvObject<'settings'> => o.kind === 'settings',
  );
  if (inQuietHours(now, timeZone, settings?.data.quietHours ?? null)) return false;
  if (!store.get(messageId)) return false;
  store.dispatch({ type: 'object.update', id: messageId, changes: { announce: true } }, 'system');
  return true;
}

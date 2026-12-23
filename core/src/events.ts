import type { MessageEvent } from '@jarvos/schema';
import type { z } from 'zod';
import type { Store } from './store.js';

/** Weckt den Agenten in einem Gespräch mit einem Ereignis; ein gelöschtes Gespräch bleibt still. */
export function wakeAgent(
  store: Store,
  conversationId: string,
  text: string,
  event: z.input<typeof MessageEvent>,
): void {
  if (!store.get(conversationId)) return;
  store.dispatch(
    {
      type: 'object.create',
      kind: 'message',
      data: { conversationId, role: 'event', text, event },
    },
    'system',
  );
}

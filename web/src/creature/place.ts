import { useSyncExternalStore } from 'react';
import { loadCreaturePlace, subscribePreferences, type CreaturePlace } from '@/preferences';

/** Wo das Wesen auf diesem Gerät im Chat sitzt; folgt Änderungen sofort. */
export function useCreaturePlace(): CreaturePlace {
  return useSyncExternalStore(subscribePreferences, loadCreaturePlace);
}

import { useSyncExternalStore } from 'react';
import { loadAdvancedMode, saveAdvancedMode } from '@/preferences';

const listeners = new Set<() => void>();
let current = loadAdvancedMode();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Der erweiterte Modus dieses Geräts. Ohne ihn schaut man im Arbeitsplatz zu, was der Agent
 * tut; mit ihm bearbeitet man Dateien selbst und hat eine eigene Shell.
 */
export function useAdvancedMode(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => current);
  return [
    on,
    (next) => {
      current = next;
      saveAdvancedMode(next);
      for (const listener of listeners) listener();
    },
  ];
}

import type { Action } from '@jarvos/schema';
import { useCallback, useState } from 'react';
import { useClient } from './jarv.js';

/** Schickt Aktionen an den Core und merkt sich den letzten Fehler für die Anzeige. */
export function useAction() {
  const client = useClient();
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (action: Action): Promise<string | undefined> => {
      try {
        setError(null);
        return await client.dispatch(action);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return undefined;
      }
    },
    [client],
  );
  return { run, error };
}

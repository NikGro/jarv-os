import type { Action } from '@jarvos/schema';
import { useCallback, useState } from 'react';
import { useClient } from './jarv.js';

/**
 * Schickt Aktionen und Anfragen an den Core und merkt sich den letzten Fehler für die Anzeige.
 * `attempt` fängt Fehler beliebiger Aufrufe, z. B. `client.request(...)`.
 */
export function useAction() {
  const client = useClient();
  const [error, setError] = useState<string | null>(null);
  const attempt = useCallback(async <T>(call: () => Promise<T>): Promise<T | undefined> => {
    try {
      setError(null);
      return await call();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    }
  }, []);
  const run = useCallback(
    (action: Action): Promise<string | undefined> => attempt(() => client.dispatch(action)),
    [attempt, client],
  );
  return { run, attempt, error, client };
}

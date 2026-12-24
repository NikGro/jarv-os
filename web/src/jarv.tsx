import {
  SYNC_PATH,
  type JarvObject,
  type ObjectKind,
  type RpcMethod,
  type RpcParams,
  type RpcResults,
  type Topic,
} from '@jarvos/schema';
import { JarvClient, type ClientState } from '@jarvos/sdk';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { startLog } from '@/report/log';

const JarvContext = createContext<JarvClient | null>(null);

function syncUrl(): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}${SYNC_PATH}`;
}

const client = new JarvClient(syncUrl());
startLog(client);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) client.wake();
});
window.addEventListener('online', () => {
  client.wake();
});

export function JarvProvider({ children }: { children: ReactNode }) {
  return <JarvContext value={client}>{children}</JarvContext>;
}

export function useClient(): JarvClient {
  const value = use(JarvContext);
  if (!value) throw new Error('useClient braucht einen JarvProvider');
  return value;
}

/**
 * Ein Ausschnitt des Zustands: Neu gezeichnet wird nur, wenn er sich ändert, nicht bei jedem Stück
 * einer Antwort. `select` liefert dafür einen einfachen Wert oder ein Objekt aus dem Zustand.
 */
export function useJarvSelect<T>(select: (state: ClientState) => T): T {
  const jarv = useClient();
  const subscribe = useCallback((listener: () => void) => jarv.subscribe(listener), [jarv]);
  return useSyncExternalStore(subscribe, () => select(jarv.state));
}

/** Der ganze live synchronisierte Zustand des Cores, für Ansichten, die viele Objekte zeigen. */
export function useJarvState(): ClientState {
  return useJarvSelect((state) => state);
}

/** Ob die Verbindung zum Core steht. */
export function useConnectionStatus(): ClientState['status'] {
  return useJarvSelect((state) => state.status);
}

/** Ein Objekt, das es nur einmal gibt: das Wesen oder die Einstellungen. */
export function useSingle<K extends ObjectKind>(kind: K): JarvObject<K> | undefined {
  return useJarvSelect(({ objects }) =>
    Object.values(objects).find((object): object is JarvObject<K> => object.kind === kind),
  );
}

/** Ruft `listener` auf, wenn der Core eine Änderung in `topic` meldet. */
export function useTopic(topic: Topic, listener: () => void): void {
  const jarv = useClient();
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(
    () =>
      jarv.onNotify((changed) => {
        if (changed === topic) latest.current();
      }),
    [jarv, topic],
  );
}

export interface Remote<T> {
  data: T | undefined;
  error: string | null;
  reload: () => void;
}

/**
 * Lädt Daten per Anfrage und hält sie aktuell: neu bei geänderten Parametern,
 * bei Änderungsmeldungen zu `topic` und nach jedem Neuverbinden.
 */
export function useRemote<M extends RpcMethod>(
  method: M,
  params: RpcParams<M>,
  topic: Topic | null,
): Remote<RpcResults[M]> {
  const jarv = useClient();
  const status = useConnectionStatus();
  const [resultState, setData] = useState<{ id: string; value: RpcResults[M] }>();
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const key = JSON.stringify(params);
  const id = method + key;
  const reload = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);
  useTopic(topic ?? 'memory', topic ? reload : noop);

  useEffect(() => {
    if (status !== 'online') return;
    let current = true;
    jarv
      .request(method, JSON.parse(key) as RpcParams<M>)
      .then((result) => {
        if (!current) return;
        setData({ id, value: result });
        setError(null);
      })
      .catch((e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      current = false;
    };
  }, [jarv, method, key, status, version, id]);

  return { data: resultState?.id === id ? resultState.value : undefined, error, reload };
}

function noop(): void {
  // Ohne Bereich wird nichts neu geladen.
}

import { JarvClient, type ClientState } from '@jarvos/sdk';
import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';

const JarvContext = createContext<JarvClient | null>(null);

function syncUrl(): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}/sync`;
}

const client = new JarvClient(syncUrl());

export function JarvProvider({ children }: { children: ReactNode }) {
  return <JarvContext value={client}>{children}</JarvContext>;
}

export function useClient(): JarvClient {
  const value = use(JarvContext);
  if (!value) throw new Error('useClient braucht einen JarvProvider');
  return value;
}

/** Der live synchronisierte Zustand des Cores. */
export function useJarvState(): ClientState {
  const jarv = useClient();
  return useSyncExternalStore(
    (listener) => jarv.subscribe(listener),
    () => jarv.state,
  );
}

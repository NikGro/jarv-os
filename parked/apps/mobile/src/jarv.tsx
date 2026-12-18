import type { ClientState, JarvClient } from '@jarvos/sdk';
import { createContext, use, useCallback, useSyncExternalStore, type ReactNode } from 'react';
import type { Route } from './connection';

interface JarvContextValue {
  client: JarvClient;
  route: Route;
}

const JarvContext = createContext<JarvContextValue | null>(null);

export function JarvProvider({
  client,
  route,
  children,
}: JarvContextValue & { children: ReactNode }) {
  return <JarvContext value={{ client, route }}>{children}</JarvContext>;
}

export function useJarv(): JarvContextValue {
  const value = use(JarvContext);
  if (!value) throw new Error('useJarv braucht einen JarvProvider');
  return value;
}

/** Der live synchronisierte Zustand des Cores. */
export function useJarvState(): ClientState {
  const { client } = useJarv();
  const subscribe = useCallback((listener: () => void) => client.subscribe(listener), [client]);
  return useSyncExternalStore(subscribe, () => client.state);
}

import type { AccountStatus } from '@jarvos/schema';
import { useRemote } from '@/jarv';

/** Zustand des KI-Anbieters, live gehalten über Änderungsmeldungen des Cores. */
export function useAccount(): AccountStatus | undefined {
  return useRemote('account.status', {}, 'account').data;
}

/** Ob der Agent sicher nicht antworten kann und der Nutzer zuerst verbinden muss. */
export function needsConnection(account: AccountStatus | undefined): boolean {
  return account?.state === 'missing' || account?.state === 'rejected';
}

import { SYNC_PATH } from '@jarvos/schema';

/** Adresse des Syncs zu einer Adresse im Heimnetz (`http://…` → `ws://…/sync`). */
export function syncUrlFor(local: string): string {
  return `${local.replace(/^http/, 'ws').replace(/\/+$/, '')}${SYNC_PATH}`;
}

export function endpointFor(local: string, path: string): string {
  return `${local.replace(/\/+$/, '')}${path}`;
}

/** Ob eine Nachricht neuer ist als die zuletzt als Mitteilung gemeldete. */
export function isNewer(at: string, announcedUntil: string): boolean {
  return at > announcedUntil;
}

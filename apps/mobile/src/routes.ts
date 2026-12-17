import { SYNC_PATH } from '@jarvos/schema';

/** Adresse des Syncs zu einer Adresse im Heimnetz (`http://…` → `ws://…/sync`). */
export function syncUrlFor(local: string): string {
  return `${local.replace(/^http/, 'ws').replace(/\/+$/, '')}${SYNC_PATH}`;
}

export function endpointFor(local: string, path: string): string {
  return `${local.replace(/\/+$/, '')}${path}`;
}

/** Wählt eine Benachrichtigung aus: neuer als die zuletzt gemeldete. */
export function isNewer(createdAt: string, announcedUntil: string): boolean {
  return createdAt > announcedUntil;
}

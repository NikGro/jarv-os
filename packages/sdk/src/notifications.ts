import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from './client.js';

export type JarvNotification = JarvObject<'notification'>;

/** Alle Benachrichtigungen, die neuesten zuerst. */
export function notificationsOf(objects: ObjectMap): JarvNotification[] {
  return objectsOfKind(objects, 'notification').sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export function isUnread(notification: JarvNotification): boolean {
  return notification.data.readAt === null;
}

/** So lange gilt eine Benachrichtigung als frisch genug, um sie dem Gerät zu melden. */
const FRESH_MS = 2 * 60_000;

/**
 * Ob ein Gerät eine Benachrichtigung von sich aus melden soll: ungelesen, nicht in den
 * Ruhezeiten entstanden und frisch. So meldet ein Gerät nach dem Verbinden keine alten.
 */
export function shouldAnnounce(notification: JarvNotification, now: Date): boolean {
  return (
    isUnread(notification) &&
    !notification.data.quiet &&
    now.getTime() - new Date(notification.createdAt).getTime() < FRESH_MS
  );
}

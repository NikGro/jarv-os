import type { ObjectMap } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { notificationsOf, shouldAnnounce, type JarvNotification } from './notifications.js';

function notification(id: string, createdAt: string, data: Partial<JarvNotification['data']> = {}) {
  return {
    id,
    kind: 'notification',
    rev: 1,
    createdAt,
    updatedAt: createdAt,
    data: {
      title: id,
      body: '',
      source: 'schedule',
      conversationId: null,
      urgent: false,
      quiet: false,
      readAt: null,
      ...data,
    },
  } satisfies JarvNotification;
}

describe('Benachrichtigungen im Web', () => {
  it('sortiert die neuesten nach oben', () => {
    const objects: ObjectMap = {
      a: notification('a', '2026-12-16T10:00:00Z'),
      b: notification('b', '2026-12-16T12:00:00Z'),
    };
    expect(notificationsOf(objects).map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('meldet nur frische, ungelesene außerhalb der Ruhezeiten', () => {
    const now = new Date('2026-12-16T12:01:00Z');
    expect(shouldAnnounce(notification('a', '2026-12-16T12:00:00Z'), now)).toBe(true);
    expect(shouldAnnounce(notification('b', '2026-12-16T11:00:00Z'), now)).toBe(false);
    expect(shouldAnnounce(notification('c', '2026-12-16T12:00:00Z', { quiet: true }), now)).toBe(
      false,
    );
    expect(
      shouldAnnounce(
        notification('d', '2026-12-16T12:00:00Z', { readAt: '2026-12-16T12:00:30Z' }),
        now,
      ),
    ).toBe(false);
  });
});

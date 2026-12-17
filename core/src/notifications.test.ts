import type { JarvObject } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { NOTIFICATION_LIMIT, notificationBody, Notifications } from './notifications.js';
import { ensureSettings } from './proactive.js';
import { Store } from './store.js';

function setup(at: string) {
  const store = new Store(':memory:');
  ensureSettings(store);
  const notifications = new Notifications(
    store,
    () => 'Europe/Berlin',
    () => new Date(at),
  );
  const all = () =>
    Object.values(store.objects).filter(
      (o): o is JarvObject<'notification'> => o.kind === 'notification',
    );
  return { store, notifications, all };
}

describe('Benachrichtigungen', () => {
  it('legt Benachrichtigungen als Objekte mit kurzem Text an', () => {
    const { notifications, all } = setup('2026-12-16T12:00:00Z');
    notifications.notify({
      title: 'Briefing',
      body: '## Dein Tag\n\n- **Zahnarzt** um 9\n\n```\ncode\n```',
      source: 'schedule',
      conversationId: 'c1',
    });
    expect(all()[0]?.data).toMatchObject({
      title: 'Briefing',
      body: 'Dein Tag - Zahnarzt um 9',
      source: 'schedule',
      conversationId: 'c1',
      quiet: false,
      readAt: null,
    });
    expect(notificationBody('a'.repeat(500))).toHaveLength(240);
  });

  it('stellt in den Ruhezeiten still zu, außer es ist dringend', () => {
    // 23:30 in Berlin, Ruhezeiten 22–7 Uhr
    const { notifications, all } = setup('2026-12-16T22:30:00Z');
    notifications.notify({ title: 'Später', body: '', source: 'agent' });
    notifications.notify({ title: 'Jetzt', body: '', source: 'agent', urgent: true });
    expect(all().map((n) => [n.data.title, n.data.quiet])).toEqual([
      ['Später', true],
      ['Jetzt', false],
    ]);
  });

  it('markiert einzelne oder alle als gelesen', () => {
    const { notifications, all } = setup('2026-12-16T12:00:00Z');
    const a = notifications.notify({ title: 'A', body: '', source: 'agent' });
    notifications.notify({ title: 'B', body: '', source: 'agent' });
    notifications.markRead([a]);
    expect(all().map((n) => n.data.readAt !== null)).toEqual([true, false]);
    notifications.markRead();
    expect(all().every((n) => n.data.readAt === '2026-12-16T12:00:00.000Z')).toBe(true);
  });

  it('behält nur die neuesten', () => {
    const { notifications, all } = setup('2026-12-16T12:00:00Z');
    for (let i = 0; i < NOTIFICATION_LIMIT + 3; i++) {
      notifications.notify({ title: `N${String(i)}`, body: '', source: 'agent' });
    }
    expect(all()).toHaveLength(NOTIFICATION_LIMIT);
    expect(all().some((n) => n.data.title === 'N0')).toBe(false);
  });
});

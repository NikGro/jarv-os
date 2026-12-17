import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n.js';
import { useClient, useJarvState } from '../jarv.js';
import { navigate } from '../router.js';
import { browserNotificationsActive } from './browser.js';
import { isUnread, notificationsOf, shouldAnnounce, type JarvNotification } from '@jarvos/sdk';

/** Ob der Tab gerade zu sehen ist. */
function useVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const onChange = () => {
      setVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
    };
  }, []);
  return visible;
}

/** Überschrift einer Benachrichtigung; ohne eigenen Titel nennt sie ihre Quelle. */
export function useNotificationTitle(): (notification: JarvNotification) => string {
  const { t } = useI18n();
  return (n) => n.data.title || t(`notifications.source.${n.data.source}`);
}

/** Markiert Benachrichtigungen als gelesen und öffnet ihr Gespräch. */
export function useOpenNotification(): (notification: JarvNotification) => void {
  const jarv = useClient();
  return (n) => {
    if (isUnread(n)) void jarv.request('notifications.markRead', { ids: [n.id] });
    if (n.data.conversationId) navigate('chat', n.data.conversationId);
  };
}

/**
 * Kümmert sich um Benachrichtigungen auf diesem Gerät: Was im offenen, sichtbaren
 * Gespräch ankommt, gilt als gelesen; anderes meldet der Browser, wenn der Tab im
 * Hintergrund liegt und das Gerät es erlaubt.
 */
export function useNotificationEffects(activeConversation: string | null): void {
  const jarv = useClient();
  const { objects } = useJarvState();
  const visible = useVisible();
  const title = useNotificationTitle();
  const open = useOpenNotification();
  const announced = useRef(new Set<string>());
  const notifications = notificationsOf(objects);

  const seen = notifications
    .filter((n) => isUnread(n) && visible && n.data.conversationId === activeConversation)
    .map((n) => n.id);
  const seenKey = seen.join(',');
  useEffect(() => {
    if (seenKey === '') return;
    void jarv.request('notifications.markRead', { ids: seenKey.split(',') });
  }, [jarv, seenKey]);

  useEffect(() => {
    if (visible || !browserNotificationsActive()) return;
    const now = new Date();
    for (const n of notifications) {
      if (announced.current.has(n.id) || !shouldAnnounce(n, now)) continue;
      announced.current.add(n.id);
      const shown = new window.Notification(title(n), { body: n.data.body, tag: n.id });
      shown.onclick = () => {
        window.focus();
        open(n);
        shown.close();
      };
    }
  });
}

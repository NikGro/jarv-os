import { useEffect, useRef } from 'react';
import { appNotifications } from '@/app/native';
import { useClient } from '@/jarv';
import { navigate } from '@/router';
import { browserNotificationsActive } from '@/notifications/browser';
import { announcementsOf, isFresh, previewText } from '@jarvos/sdk';

/**
 * Meldet sich Jarv von selbst, während der Tab im Hintergrund liegt, zeigt der Browser die
 * Antwort als Mitteilung, sofern dieses Gerät es erlaubt. Ein Klick öffnet das Gespräch.
 * Die App meldet sich selbst; hier fragt iOS nur einmal, ob sie es darf.
 */
export function useAnnouncements(creatureName: string): void {
  const jarv = useClient();
  const shown = useRef(new Set<string>());

  useEffect(() => {
    void appNotifications('state').then((state) =>
      state === 'ask' ? appNotifications('request') : null,
    );
  }, []);

  useEffect(() => {
    const announce = () => {
      if (document.visibilityState === 'visible' || !browserNotificationsActive()) return;
      const now = new Date();
      for (const message of announcementsOf(jarv.state.objects)) {
        if (shown.current.has(message.id) || !isFresh(message, now)) continue;
        shown.current.add(message.id);
        const notification = new window.Notification(creatureName, {
          body: previewText(message.data.text),
          tag: message.id,
        });
        notification.onclick = () => {
          window.focus();
          navigate('chat', message.data.conversationId);
          notification.close();
        };
      }
    };
    announce();
    return jarv.subscribe(announce);
  }, [jarv, creatureName]);
}

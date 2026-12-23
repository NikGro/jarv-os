import { useCallback, useEffect, useState } from 'react';
import { appNotifications, nativeApp } from '@/app/native';
import {
  browserBlocker,
  browserNotificationsActive,
  setBrowserNotifications,
  type BrowserBlocker,
} from '@/notifications/browser';

/** Ob dieses Gerät Mitteilungen zeigt, noch gefragt werden kann oder warum es nicht geht. */
export type NotificationState = 'on' | 'off' | BrowserBlocker | 'app';

/** In der App entscheidet iOS, im Browser dieser selbst und die Wahl der Person. */
async function read(
  action: 'state' | 'request' | 'settings' = 'state',
): Promise<NotificationState> {
  if (!nativeApp()) return browserBlocker() ?? (browserNotificationsActive() ? 'on' : 'off');
  const permission = await appNotifications(action);
  if (permission === null) return 'unsupported';
  return permission === 'granted' ? 'on' : permission === 'ask' ? 'off' : 'app';
}

export function useNotifications(): {
  state: NotificationState | null;
  change: (on: boolean) => void;
} {
  const [state, setState] = useState<NotificationState | null>(null);
  useEffect(() => {
    let current = true;
    const refresh = () => {
      void read().then((next) => {
        if (current) setState(next);
      });
    };
    refresh();
    // Zurück aus den Einstellungen des Geräts kann es anders aussehen.
    document.addEventListener('visibilitychange', refresh);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const change = useCallback((on: boolean) => {
    const done = nativeApp()
      ? read(on ? 'request' : 'settings')
      : setBrowserNotifications(on).then(() => read());
    void done.then(setState);
  }, []);
  return { state, change };
}

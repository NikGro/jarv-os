/** Browser-Benachrichtigungen gelten pro Gerät; die Wahl steht deshalb im Browser. */
const KEY = 'jarvos.notifications.browser';

/** Warum dieses Gerät keine Browser-Benachrichtigungen zeigen kann, oder `null`. */
export type BrowserBlocker = 'insecure' | 'unsupported' | 'denied';

export function browserBlocker(): BrowserBlocker | null {
  if (!window.isSecureContext) return 'insecure';
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return null;
}

/** Ob dieses Gerät Benachrichtigungen zeigen soll und darf. */
export function browserNotificationsActive(): boolean {
  return (
    localStorage.getItem(KEY) === 'on' &&
    browserBlocker() === null &&
    Notification.permission === 'granted'
  );
}

export function browserNotificationsWanted(): boolean {
  return localStorage.getItem(KEY) === 'on';
}

/** Schaltet Browser-Benachrichtigungen ein (fragt dabei nach der Erlaubnis) oder aus. */
export async function setBrowserNotifications(on: boolean): Promise<boolean> {
  if (!on) {
    localStorage.removeItem(KEY);
    return false;
  }
  if (browserBlocker() !== null) return false;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return false;
  localStorage.setItem(KEY, 'on');
  return true;
}

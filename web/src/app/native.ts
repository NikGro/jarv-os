import { isNewer } from './version';
import ios from '../../../ios/version.json';

/** Ob die App Mitteilungen zeigen darf; `ask`, solange iOS noch nicht gefragt hat. */
type NotificationPermission = 'ask' | 'granted' | 'denied';

/** Worum die Oberfläche die App bittet. */
type AppMessage =
  | { type: 'haptic' }
  | { type: 'log' }
  | { type: 'sent'; name: string }
  | { type: 'sharePending' }
  | { type: 'shareRead' | 'shareDone'; id: string }
  | { type: 'creature'; image: string }
  | { type: 'notifications'; action: 'state' | 'request' | 'settings' };

declare global {
  interface Window {
    /** Setzt die iPhone-App (`ios/Sources/Page.swift`), bevor die Seite lädt. */
    jarvApp?: { version: string };
    /** Nimmt in der App Bitten der Oberfläche entgegen. */
    webkit?: {
      messageHandlers?: { jarv?: { postMessage: (message: AppMessage) => Promise<unknown> } };
    };
  }
}

/** Die App, in der diese Oberfläche läuft; `null` im Browser. */
export function nativeApp(): { version: string; outdated: boolean } | null {
  const { jarvApp } = window;
  return jarvApp
    ? { version: jarvApp.version, outdated: isNewer(jarvApp.version, ios.version) }
    : null;
}

/** Ob hier der Browser eines iPhones läuft: Dort lässt sich die App gleich installieren. */
export function iphoneBrowser(): boolean {
  return nativeApp() === null && navigator.userAgent.includes('iPhone');
}

/** Ein leichter Tick in der App, etwa wenn die Navigation einrastet; im Browser nichts. */
export function haptic(): void {
  void window.webkit?.messageHandlers?.jarv?.postMessage({ type: 'haptic' });
}

/** Das Protokoll der App; leer im Browser und in einer App, die es noch nicht herausgibt. */
export async function appLog(): Promise<string[]> {
  try {
    const lines = await window.webkit?.messageHandlers?.jarv?.postMessage({ type: 'log' });
    return (lines ?? []) as string[];
  } catch {
    return [];
  }
}

/** Gibt der App das Bild des Wesens (PNG als Data-URL) für ihre Ladeansicht. */
export function shareCreature(image: string): void {
  window.webkit?.messageHandlers?.jarv?.postMessage({ type: 'creature', image }).catch(() => {
    // Eine ältere App kennt die Bitte noch nicht.
  });
}

/**
 * Mitteilungen der App: nachsehen, iOS fragen lassen oder die Einstellungen von iOS öffnen.
 * `null` im Browser und in einer App, die das noch nicht kann.
 */
export async function appNotifications(
  action: 'state' | 'request' | 'settings',
): Promise<NotificationPermission | null> {
  const app = window.webkit?.messageHandlers?.jarv;
  if (!app) return null;
  return (await app.postMessage({ type: 'notifications', action })) as NotificationPermission;
}

/**
 * Die App meldet die Höhe der Tastatur, die über der Seite liegt. Danach richten sich die
 * Ansichten (`--keyboard` in index.css), und das Feld, in das man schreibt, bleibt zu sehen.
 */
export function followKeyboard(): void {
  let frame = 0;
  let height = 0;
  let applied = 0;
  window.addEventListener('jarv:keyboard', (event) => {
    const next = (event as CustomEvent<number>).detail;
    if (!Number.isFinite(next)) return;
    height = Math.max(0, Math.round(next));
    if (frame || height === applied) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (height === applied) return;
      applied = height;
      document.documentElement.style.setProperty('--keyboard', String(height) + 'px');
      // The pinned composer already follows the keyboard. Scrolling it fights WebKit.
      const field = document.activeElement;
      if (height && field && !field.closest('[data-composer]')) {
        field.scrollIntoView({ block: 'nearest' });
      }
    });
  });
}

const SOURCE = 'https://github.com/NikGro/jarv-os/releases/download/ios/sidestore-source.json';
/** Öffnet SideStore mit der Quelle der App; dort lässt sie sich installieren und aktualisieren. */
export const SIDESTORE_URL = `sidestore://source?url=${encodeURIComponent(SOURCE)}`;

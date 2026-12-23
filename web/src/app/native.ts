import ios from '../../../ios/version.json';

/** Worum die Oberfläche die App bittet. */
type AppMessage = { type: 'haptic' };

declare global {
  interface Window {
    /** Setzt die iPhone-App (`ios/Sources/WebView.swift`), bevor die Seite lädt. */
    jarvApp?: { version: string };
    /** Nimmt in der App Bitten der Oberfläche entgegen. */
    webkit?: { messageHandlers?: { jarv?: { postMessage: (message: AppMessage) => void } } };
  }
}

/** Die App, in der diese Oberfläche läuft; `null` im Browser. */
export function nativeApp(): { version: string; outdated: boolean } | null {
  const { jarvApp } = window;
  return jarvApp ? { version: jarvApp.version, outdated: jarvApp.version !== ios.version } : null;
}

/** Ob hier der Browser eines iPhones läuft: Dort lässt sich die App gleich installieren. */
export function iphoneBrowser(): boolean {
  return nativeApp() === null && navigator.userAgent.includes('iPhone');
}

/** Ein leichter Tick in der App, etwa wenn die Navigation einrastet; im Browser nichts. */
export function haptic(): void {
  window.webkit?.messageHandlers?.jarv?.postMessage({ type: 'haptic' });
}

const SOURCE = 'https://github.com/NikGro/jarv-os/releases/download/ios/sidestore-source.json';
/** Öffnet SideStore mit der Quelle der App; dort lässt sie sich installieren und aktualisieren. */
export const SIDESTORE_URL = `sidestore://source?url=${encodeURIComponent(SOURCE)}`;

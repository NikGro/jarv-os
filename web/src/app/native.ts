import ios from '../../../ios/version.json';

declare global {
  interface Window {
    /** Setzt die iPhone-App (`ios/Sources/WebView.swift`), bevor die Seite lädt. */
    jarvApp?: { version: string };
  }
}

/** Die App, in der diese Oberfläche läuft; `null` im Browser. */
export function nativeApp(): { version: string; outdated: boolean } | null {
  const { jarvApp } = window;
  return jarvApp ? { version: jarvApp.version, outdated: jarvApp.version !== ios.version } : null;
}

const SOURCE = 'https://github.com/NikGro/jarv-os/releases/download/ios/sidestore-source.json';
/** Öffnet SideStore mit der Quelle der App; dort lässt sie sich installieren und aktualisieren. */
export const SIDESTORE_URL = `sidestore://source?url=${encodeURIComponent(SOURCE)}`;

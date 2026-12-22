import { nativeApp } from '@/app/native';
import { useSyncExternalStore } from 'react';

/** Merkt sich pro Gerät, dass der Hinweis weggeklickt wurde. */
const DISMISSED_KEY = 'jarvos.install.dismissed';

/** Das Ereignis, mit dem Chrome auf Android anbietet, die Seite als App zu installieren. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

// Das Ereignis kommt früh und nur einmal: deshalb schon beim Laden des Moduls lauschen.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferred = event as InstallPromptEvent;
  changed();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  changed();
});

/** Ob die Seite schon als installierte App läuft. */
function standalone(): boolean {
  return (
    nativeApp() !== null ||
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Safari auf iPhone oder iPad; iPadOS gibt sich als Mac mit Touch aus. */
function iosSafari(): boolean {
  const agent = navigator.userAgent;
  const ios =
    /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  return ios && !/CriOS|FxiOS|EdgiOS/.test(agent);
}

/** Welche Art Hinweis dieses Gerät braucht, oder `null`. */
export type InstallOffer = 'prompt' | 'ios';

function currentOffer(): InstallOffer | null {
  if (standalone() || localStorage.getItem(DISMISSED_KEY)) return null;
  if (deferred) return 'prompt';
  if (iosSafari()) return 'ios';
  return null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallOffer(): InstallOffer | null {
  return useSyncExternalStore(subscribe, currentOffer);
}

/** Öffnet den Installationsdialog des Browsers. */
export async function install(): Promise<void> {
  if (!deferred) return;
  const event = deferred;
  await event.prompt();
  await event.userChoice;
  deferred = null;
  changed();
}

export function dismissInstall(): void {
  localStorage.setItem(DISMISSED_KEY, '1');
  changed();
}

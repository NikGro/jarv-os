import type { JarvClient } from '@jarvos/sdk';

const KEY = 'jarvos.log';
const MAX_ENTRIES = 100;

/**
 * Was in einem öffentlichen Bericht nichts verloren hat: Adressen von Geräten und Kennungen, etwa
 * von Gesprächen.
 */
export function withoutTraces(text: string): string {
  return text
    .replace(/\b(https?|wss?):\/\/[^\s/)]+/g, '…')
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '…')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '…');
}

/** Das Protokoll der Oberfläche in diesem Tab; es übersteht ein Neuladen. */
export function readLog(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function note(text: string): void {
  const time = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const entry = `${time} Web: ${withoutTraces(text).slice(0, 600)}`;
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...readLog(), entry].slice(-MAX_ENTRIES)));
  } catch {
    // Ohne Speicher gibt es kein Protokoll; die Oberfläche läuft weiter.
  }
}

const describe = (error: unknown) =>
  error instanceof Error ? `${String(error)}\n${error.stack ?? ''}` : String(error);

/** Hält fest, was bei der Fehlersuche hilft, nie Inhalte aus Gesprächen. */
export function startLog(client: JarvClient): void {
  note('Oberfläche geladen');
  let status = client.state.status;
  client.subscribe((state) => {
    if (state.status === status) return;
    status = state.status;
    note(`Verbindung: ${status}`);
  });
  document.addEventListener('visibilitychange', () => {
    note(document.hidden ? 'Verdeckt' : 'Wieder sichtbar');
  });
  window.addEventListener('error', (event) => {
    note(`Fehler: ${describe(event.error ?? event.message)}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    note(`Fehler: ${describe(event.reason)}`);
  });
}

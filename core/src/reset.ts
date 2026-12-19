import { readFileSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Merker im Datenordner: Beim nächsten Start wird alles gelöscht. */
const MARKER = '.zuruecksetzen';

/**
 * Merkt das Zurücksetzen auf Werkseinstellungen vor. Gelöscht wird erst beim nächsten Start,
 * bevor der Core Datenbank und Dateien öffnet; der Container startet nach dem Beenden neu.
 */
export function resetPending(dataDir: string) {
  return existsSync(join(dataDir, MARKER));
}

export async function completeReset(dataDir: string, workspace?: { clear: () => Promise<void> }) {
  if (!resetPending(dataDir)) return false;
  if (readFileSync(join(dataDir, MARKER), 'utf8') === 'workspace' && !workspace)
    throw new Error('Arbeitsplatz zum Zurücksetzen erforderlich');
  await workspace?.clear();
  return resetIfRequested(dataDir);
}

export function requestReset(dataDir: string, withWorkspace = false): void {
  writeFileSync(join(dataDir, MARKER), withWorkspace ? 'workspace' : '');
}

/** Löscht den Datenordner, wenn das Zurücksetzen vorgemerkt ist, und meldet, ob es so war. */
export function resetIfRequested(dataDir: string): boolean {
  if (!existsSync(join(dataDir, MARKER))) return false;
  for (const name of readdirSync(dataDir)) {
    if (name !== MARKER) rmSync(join(dataDir, name), { recursive: true, force: true });
  }
  rmSync(join(dataDir, MARKER));
  return true;
}

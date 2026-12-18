import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Merker im Datenordner: Beim nächsten Start wird alles gelöscht. */
const MARKER = '.zuruecksetzen';

/**
 * Merkt das Zurücksetzen auf Werkseinstellungen vor. Gelöscht wird erst beim nächsten Start,
 * bevor der Core Datenbank und Dateien öffnet; der Container startet nach dem Beenden neu.
 */
export function requestReset(dataDir: string): void {
  writeFileSync(join(dataDir, MARKER), '');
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

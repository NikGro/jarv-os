import { mkdirSync, readFileSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { SystemStatus, type SystemRequest } from '@jarvos/schema';
import { Emitter } from './emitter.js';

const STATUS_FILE = 'status.json';

/**
 * Die Verbindung zum Betriebssystem unter dem Core: ein gemeinsamer Ordner statt Rechten.
 * Das System legt seinen Zustand in `status/` ab; Aufträge sind leere Dateien in `requests/`,
 * die es abholt. Was ein Auftrag tut, entscheidet allein das System (`os/`).
 */
export class System {
  readonly changes = new Emitter();
  readonly #dir: string;
  readonly #watcher: FSWatcher;

  constructor(dir: string) {
    this.#dir = dir;
    mkdirSync(join(dir, 'status'), { recursive: true });
    mkdirSync(join(dir, 'requests'), { recursive: true });
    this.#watcher = watch(join(dir, 'status'), (_, name) => {
      if (name === STATUS_FILE) this.changes.emit();
    });
  }

  /** `null`, solange das System noch nichts abgelegt hat. */
  status(): SystemStatus | null {
    try {
      return SystemStatus.parse(
        JSON.parse(readFileSync(join(this.#dir, 'status', STATUS_FILE), 'utf8')),
      );
    } catch {
      return null;
    }
  }

  request(request: SystemRequest): void {
    writeFileSync(join(this.#dir, 'requests', request), '');
  }

  close(): void {
    this.#watcher.close();
  }
}

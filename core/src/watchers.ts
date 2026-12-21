import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readJson, writeJson } from './sealed.js';
const digest = (key: string, line: string) =>
  createHash('sha256').update(key).update('\0').update(line).digest('hex');
import type { JarvObject, ObjectData, WatchStart } from '@jarvos/schema';
import type { Store } from './store.js';

/** Was ein Befehl im Arbeitsplatz meldet; `prompt` und `event` nur, wenn er mit `prompts` lief. */
export interface WatchHandlers {
  line: (text: string) => void;
  prompt?: (text: string, data: string | null) => void;
  event?: (data: string) => void;
  exit: (code: number | null, error: string) => void;
}

/** Startet einen Befehl im Arbeitsplatz und gibt zurück, wie man ihn beendet. */
export type OpenWatch = (start: WatchStart, on: WatchHandlers) => () => void;

/** So lange sammelt der Core Zeilen, bevor er den Ablauf startet. */
export const BATCH_MS = 5_000;
/** Mindestabstand zwischen zwei Abläufen desselben Skript-Auslösers. */
export const COOLDOWN_MS = 60_000;
/** So viele Zeilen bekommt ein Ablauf höchstens; der Rest wird nur gezählt. */
export const MAX_LINES = 50;
/** Wartezeit bis zum Neustart eines beendeten Befehls; verdoppelt sich bis zum Höchstwert. */
export const RETRY_MS = 30_000;
export const MAX_FAILURES = 5;
/** Lief ein Befehl so lange, beginnt die Wartezeit nach seinem Ende wieder von vorn. */
const STABLE_MS = 5 * 60_000;

type Watcher = JarvObject<'watcher'>;

interface Run {
  replay: string[];
  key: string;
  failures: number;
  stop: () => void;
  startedAt: number;
}

interface Batch {
  key: string;
  lines: string[];
  skipped: number;
  timer: ReturnType<typeof setTimeout>;
}

export interface WatchersOptions {
  store: Store;
  /** Ohne Arbeitsplatz `null`: Skript-Auslöser melden dann, dass sie nicht laufen können. */
  open: OpenWatch | null;
  /** Startet den Ablauf mit den gesammelten Zeilen. */
  wake: (id: string, lines: string[], skipped: number) => void;
  failed?: (watcher: Watcher) => void;
  dir?: string;
  now?: () => number;
}

/**
 * Skript-Auslöser: Hält für jeden eingeschalteten seinen Befehl am Laufen. Jede Zeile der
 * Ausgabe ist ein Ereignis; die Zeilen sammelt er kurz und startet höchstens einmal pro Minute
 * den Ablauf damit. Endet ein Befehl, startet er ihn mit wachsendem Abstand neu und zeigt den
 * Grund am Auslöser.
 */
export class Watchers {
  readonly #store: Store;
  readonly #open: OpenWatch | null;
  readonly #wake: WatchersOptions['wake'];
  readonly #failed: WatchersOptions['failed'];
  readonly #now: () => number;
  readonly #runs = new Map<string, Run>();
  /** Beendete Befehle, die auf ihren Neustart warten, mit dem Befehl von damals. */
  readonly #waiting = new Map<string, { key: string; timer: ReturnType<typeof setTimeout> }>();
  readonly #batches = new Map<string, Batch>();
  readonly #lastWake = new Map<string, number>();
  #unsubscribe: (() => void) | undefined;

  readonly #file: string | undefined;
  readonly #recent: Record<string, string[]>;
  constructor({ store, open, wake, failed, dir, now = Date.now }: WatchersOptions) {
    this.#file = dir ? join(dir, 'script-replay.json') : undefined;
    this.#recent = this.#file ? readJson(this.#file, {}) : {};
    this.#store = store;
    this.#open = open;
    this.#wake = wake;
    this.#failed = failed;
    this.#now = now;
  }

  start(): void {
    this.sync();
    this.#unsubscribe = this.#store.subscribe(({ event }) => {
      if (event.type !== 'object.deleted' && event.object.kind !== 'watcher') return;
      // Erst nach dem laufenden Event, damit die Clients die Änderungen in Reihenfolge sehen.
      queueMicrotask(() => {
        this.sync();
      });
    });
  }

  stop(): void {
    this.#unsubscribe?.();
    for (const id of [...this.#runs.keys()]) this.#halt(id);
    for (const id of [...this.#waiting.keys()]) this.#forget(id);
    for (const id of this.#batches.keys()) this.#forgetBatch(id);
    this.#lastWake.clear();
  }

  /** Bringt die laufenden Befehle mit den Skript-Auslösern in Einklang. */
  sync(): void {
    const watchers = new Map(
      this.#store
        .byKind('watcher')
        .filter((w) => w.data.enabled)
        .map((w) => [w.id, w]),
    );
    for (const id of Object.keys(this.#recent))
      if (!this.#store.get(id)) {
        Reflect.deleteProperty(this.#recent, id);
        if (this.#file) writeJson(this.#file, this.#recent);
      }
    for (const [id, run] of [...this.#runs]) {
      const watcher = watchers.get(id);
      if (!watcher || run.key !== keyOf(watcher)) this.#halt(id);
    }
    for (const [id, waiting] of [...this.#waiting]) {
      // Ausgeschaltet oder geändert: nicht auf den alten Neustart warten.
      const watcher = watchers.get(id);
      if (!watcher || waiting.key !== keyOf(watcher)) this.#forget(id);
    }
    for (const [id, batch] of this.#batches) {
      const watcher = watchers.get(id);
      if (!watcher || keyOf(watcher) !== batch.key) this.#forgetBatch(id);
    }
    for (const id of this.#lastWake.keys()) {
      if (!watchers.has(id)) this.#lastWake.delete(id);
    }
    for (const watcher of watchers.values()) {
      if (!this.#runs.has(watcher.id) && !this.#waiting.has(watcher.id)) this.#launch(watcher);
    }
  }

  #launch(watcher: Watcher, failures = 0): void {
    const { id } = watcher;
    if (!this.#open) {
      this.#update(id, { state: 'failed', error: 'Kein Arbeitsplatz eingerichtet.' });
      return;
    }
    const { command } = watcher.data;
    const run: Run = {
      replay: [...(this.#recent[id] ?? [])],
      key: keyOf(watcher),
      failures,
      stop: () => undefined,
      startedAt: this.#now(),
    };
    this.#runs.set(id, run);
    run.stop = this.#open(
      { command },
      {
        line: (text) => {
          if (this.#runs.get(id) !== run) return;
          // Only suppress an ordered replay at process start. Later identical lines are valid events.
          if (run.replay.length) {
            const index = run.replay.indexOf(digest(run.key, text));
            if (index >= 0) {
              run.replay.splice(0, index + 1);
              return;
            }
            run.replay = [];
          }
          this.#collect(id, run.key, text);
        },
        exit: (code, error) => {
          if (this.#runs.get(id) === run) this.#ended(id, run, code, error);
        },
      },
    );
    if (this.#runs.get(id) === run) this.#update(id, { state: 'running', error: null });
  }

  #collect(id: string, key: string, text: string): void {
    let batch = this.#batches.get(id);
    if (!batch) {
      const ready = (this.#lastWake.get(id) ?? -Infinity) + COOLDOWN_MS;
      const delay = Math.max(BATCH_MS, ready - this.#now());
      const timer = setTimeout(() => {
        this.#flush(id);
      }, delay);
      batch = { key, lines: [], skipped: 0, timer };
      this.#batches.set(id, batch);
    }
    if (batch.lines.length < MAX_LINES) batch.lines.push(text);
    else batch.skipped += 1;
  }

  #flush(id: string): void {
    const batch = this.#batches.get(id);
    if (!batch) return;
    this.#forgetBatch(id);
    const watcher = this.#store.get(id) as Watcher | undefined;
    if (watcher?.kind !== 'watcher' || !watcher.data.enabled || keyOf(watcher) !== batch.key)
      return;
    this.#lastWake.set(id, this.#now());
    this.#wake(id, batch.lines, batch.skipped);
    this.#recent[id] = [
      ...(this.#recent[id] ?? []),
      ...batch.lines.map((line) => digest(batch.key, line)),
    ].slice(-MAX_LINES);
    if (this.#file) writeJson(this.#file, this.#recent);
  }

  #forgetBatch(id: string): void {
    clearTimeout(this.#batches.get(id)?.timer);
    this.#batches.delete(id);
  }

  #ended(id: string, run: Run, code: number | null, error: string): void {
    this.#runs.delete(id);
    const stable = this.#now() - run.startedAt >= STABLE_MS;
    const failures = stable ? 1 : run.failures + 1;
    const reason =
      error ||
      (code === null ? 'Der Befehl wurde beendet.' : `Der Befehl endete mit Code ${String(code)}.`);
    const current = this.#store.get(id) as Watcher | undefined;
    if (current?.kind !== 'watcher' || !current.data.enabled) return;
    if (failures >= MAX_FAILURES) {
      const notice = `Nach ${String(MAX_FAILURES)} Abbrüchen deaktiviert. `;
      this.#update(id, {
        enabled: false,
        state: 'failed',
        error: (notice + reason).slice(0, 1000),
      });
      this.#failed?.(current);
      return;
    }
    const timer = setTimeout(
      () => {
        this.#waiting.delete(id);
        const watcher = this.#store.get(id) as Watcher | undefined;
        if (watcher?.kind === 'watcher' && watcher.data.enabled && keyOf(watcher) === run.key)
          this.#launch(watcher, failures);
        else this.sync();
      },
      RETRY_MS * 2 ** (failures - 1),
    );
    this.#waiting.set(id, { key: run.key, timer });
    this.#update(id, { state: 'failed', error: reason.slice(0, 1000) });
  }

  #halt(id: string): void {
    const run = this.#runs.get(id);
    if (!run) return;
    this.#runs.delete(id);
    run.stop();
  }

  #forget(id: string): void {
    clearTimeout(this.#waiting.get(id)?.timer);
    this.#waiting.delete(id);
  }

  /** Schreibt Zustand und Fehler, aber nur, wenn sich etwas ändert. */
  #update(id: string, changes: Partial<ObjectData<'watcher'>>): void {
    const current = this.#store.get(id) as Watcher | undefined;
    if (current?.kind !== 'watcher') return;
    const changed = Object.entries(changes).some(
      ([key, value]) => current.data[key as keyof ObjectData<'watcher'>] !== value,
    );
    if (changed) this.#store.dispatch({ type: 'object.update', id, changes }, 'system');
  }
}

function keyOf({ data: { command } }: Watcher): string {
  return command;
}

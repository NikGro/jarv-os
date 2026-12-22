import type { Store } from './store.js';

/** So lange bleibt eine erledigte Aufgabe nach ihrer letzten Änderung im Plan. */
export const DONE_TASK_TTL_MS = 60 * 60 * 1000;
/** So lange bleibt eine Änderung im Event-Log. */
export const EVENT_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const SWEEP_MS = 5 * 60 * 1000;

/**
 * Räumt auf: erledigte Aufgaben aus dem Plan, sobald sie eine Stunde lang unverändert abgehakt
 * sind, und Änderungen nach 90 Tagen aus dem Event-Log.
 */
export class Sweeper {
  readonly #store: Store;
  readonly #now: () => Date;
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(store: Store, now: () => Date = () => new Date()) {
    this.#store = store;
    this.#now = now;
  }

  start(): void {
    this.sweep();
    this.#timer = setInterval(() => {
      this.sweep();
    }, SWEEP_MS);
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  sweep(): void {
    const now = this.#now().getTime();
    this.#store.pruneEvents(new Date(now - EVENT_TTL_MS));
    const cutoff = now - DONE_TASK_TTL_MS;
    const stale = this.#store
      .byKind('task')
      .filter((task) => task.data.status === 'closed' && Date.parse(task.updatedAt) <= cutoff);
    for (const { id } of stale) this.#store.dispatch({ type: 'object.delete', id }, 'system');
  }
}

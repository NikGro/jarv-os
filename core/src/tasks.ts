import type { JarvObject } from '@jarvos/schema';
import type { Store } from './store.js';

/** So lange bleibt eine erledigte Aufgabe nach ihrer letzten Änderung im Plan. */
export const DONE_TASK_TTL_MS = 60 * 60 * 1000;
const SWEEP_MS = 5 * 60 * 1000;

/** Räumt erledigte Aufgaben aus dem Plan, sobald sie eine Stunde lang unverändert abgehakt sind. */
export class TaskSweeper {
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
    const cutoff = this.#now().getTime() - DONE_TASK_TTL_MS;
    const stale = Object.values(this.#store.objects).filter(
      (object): object is JarvObject<'task'> =>
        object.kind === 'task' &&
        (object as JarvObject<'task'>).data.done &&
        Date.parse(object.updatedAt) <= cutoff,
    );
    for (const { id } of stale) this.#store.dispatch({ type: 'object.delete', id }, 'system');
  }
}

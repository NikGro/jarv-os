import type { Gesture, ClientObject, ClientObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';

/** So lange dauert eine Geste. */
export const GESTURE_MS = 1900;
/** Mehr Gesten warten nicht; ältere verfallen, damit das Wesen nicht hinterherhinkt. */
export const MAX_PENDING = 2;

/** Eine Geste, die gerade läuft. `id` unterscheidet zwei gleiche Gesten nacheinander. */
export interface GestureCue {
  gesture: Gesture;
  id: number;
}

/**
 * Spielt die Gesten aus den Antworten des Agenten nacheinander ab. Gezeigt wird nur, was
 * nach dem ersten Blick dazukommt: Alte Antworten wiederholen beim Laden keine Gesten.
 */
export class GestureQueue {
  #seen: Map<string, number> | null = null;
  #pending: Gesture[] = [];
  #current: GestureCue | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #count = 0;
  readonly #listeners = new Set<() => void>();

  /** Nimmt neue Gesten aus dem aktuellen Zustand auf. */
  observe(objects: ClientObjectMap): void {
    const replies = objectsOfKind(objects, 'message').filter(
      (m): m is ClientObject<'message'> => m.data.role === 'agent',
    );
    const first = this.#seen === null;
    const seen = (this.#seen ??= new Map<string, number>());
    for (const { id, data } of replies) {
      const known = seen.get(id) ?? (first ? data.gestures.length : 0);
      seen.set(id, data.gestures.length);
      for (const gesture of data.gestures.slice(known)) this.#enqueue(gesture);
    }
    this.#advance();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly current = (): GestureCue | null => this.#current;

  dispose(): void {
    clearTimeout(this.#timer);
    this.#listeners.clear();
  }

  #enqueue(gesture: Gesture): void {
    const last = this.#pending.at(-1) ?? this.#current?.gesture;
    if (gesture === last) return;
    this.#pending.push(gesture);
    if (this.#pending.length > MAX_PENDING) this.#pending.shift();
  }

  #advance(): void {
    if (this.#current) return;
    const next = this.#pending.shift();
    if (!next) return;
    this.#current = { gesture: next, id: ++this.#count };
    this.#emit();
    this.#timer = setTimeout(() => {
      this.#current = null;
      this.#emit();
      this.#advance();
    }, GESTURE_MS);
  }

  #emit(): void {
    for (const listener of this.#listeners) listener();
  }
}

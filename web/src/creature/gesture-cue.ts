import type { Gesture } from '@jarvos/schema';

/** So lange dauert eine Geste. */
export const GESTURE_MS = 1900;

/** Eine Geste, die gerade läuft. `id` unterscheidet zwei gleiche Gesten nacheinander. */
export interface GestureCue {
  gesture: Gesture;
  id: number;
}

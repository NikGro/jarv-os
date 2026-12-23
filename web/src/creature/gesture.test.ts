import type { Gesture, JarvObject, ObjectData, ObjectMap } from '@jarvos/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GestureQueue } from '@/creature/gesture';
import { GESTURE_MS } from '@/creature/gesture-cue';

function replies(...gestures: Gesture[][]): ObjectMap {
  const map: ObjectMap = {};
  gestures.forEach((list, i) => {
    const id = `m${String(i)}`;
    map[id] = {
      id,
      kind: 'message',
      rev: 1,
      createdAt: '2026-12-16T12:00:00Z',
      updatedAt: '2026-12-16T12:00:00Z',
      data: {
        conversationId: 'c1',
        role: 'agent',
        text: '',
        status: 'streaming',
        gestures: list,
      } as ObjectData<'message'>,
    } satisfies JarvObject<'message'>;
  });
  return map;
}

describe('Gesten des Wesens', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('zeigt nur neue Gesten, nacheinander', () => {
    const queue = new GestureQueue();
    queue.observe(replies(['nod']));
    expect(queue.current()).toBeNull();

    queue.observe(replies(['nod', 'idea', 'headshake']));
    expect(queue.current()?.gesture).toBe('idea');
    vi.advanceTimersByTime(GESTURE_MS);
    expect(queue.current()?.gesture).toBe('headshake');
    vi.advanceTimersByTime(GESTURE_MS);
    expect(queue.current()).toBeNull();
  });

  it('nimmt Gesten neuer Antworten vollständig auf und überspringt Doppelte', () => {
    const queue = new GestureQueue();
    queue.observe({});
    const listener = vi.fn();
    queue.subscribe(listener);
    queue.observe(replies(['puzzled', 'puzzled']));
    expect(queue.current()).toMatchObject({ gesture: 'puzzled', id: 1 });
    vi.advanceTimersByTime(GESTURE_MS);
    expect(queue.current()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('lässt ältere Gesten verfallen, wenn zu viele warten', () => {
    const queue = new GestureQueue();
    queue.observe({});
    queue.observe(replies(['idea', 'nod', 'puzzled', 'headshake']));
    const shown: (Gesture | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      shown.push(queue.current()?.gesture);
      vi.advanceTimersByTime(GESTURE_MS);
    }
    expect(shown).toEqual(['puzzled', 'headshake', undefined, undefined]);
  });
});

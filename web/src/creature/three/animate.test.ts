import { Group, Mesh, Object3D, Sprite, SpriteMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { Gesture } from '@jarvos/schema';
import { GESTURE_MS } from '@/creature/gesture-cue';
import type { Mood } from '@/creature/mood';
import { createPoseState, updatePose } from '@/creature/three/animate';
import type { Rig } from '@/creature/three/rig';

/** Ein Gerüst aus schlichten Objekten, ohne Texturen und Fell; die Animation bewegt nur sie. */
function bareRig(): Rig {
  const sprite = () => new Sprite(new SpriteMaterial());
  return {
    root: new Group(),
    pose: new Group(),
    body: new Group(),
    gaze: new Group(),
    eyes: [new Group(), new Group()],
    loadingEyes: [new Object3D(), new Object3D()],
    workScreen: { group: new Group(), glow: sprite(), frame: sprite(), code: sprite() },
    eyesClosed: new Object3D(),
    eyesHappy: new Object3D(),
    brows: new Object3D(),
    focusBrows: new Object3D(),
    thought: [new Mesh(), new Mesh(), new Mesh()],
    zz: [sprite(), sprite()],
    sparkles: [sprite(), sprite()],
    bulb: sprite(),
    question: sprite(),
    sweat: new Object3D(),
    peak: 1,
    fur: [],
    setColor: () => undefined,
    setShells: () => undefined,
    dispose: () => undefined,
  };
}

type Step = { at: number; mood: Mood; gesture?: Gesture };

/**
 * Spielt Bilder mit 60 Hz ab und meldet den größten Sprung von Körper und Haltung in den
 * Bildern rund um jeden Wechsel: neue Stimmung, Beginn und Ende einer Geste, Ende der
 * Freudenhüpfer. Zwischen zwei Bildern darf sich dort nur wenig ändern.
 */
function stepAtChanges(script: Step[]) {
  const rig = bareRig();
  const state = createPoseState(script[0]?.mood ?? 'awake', 0);
  const frame = 1000 / 60;
  const moments = script.flatMap(({ at, mood, gesture }) => [
    at,
    ...(gesture ? [at + GESTURE_MS] : []),
    ...(mood === 'happy' ? [at + 1400] : []),
  ]);
  const near = (now: number) => moments.some((m) => now >= m - frame && now <= m + 2 * frame);
  let largest = 0;
  let previous: number[] | null = null;
  const end = (script.at(-1)?.at ?? 0) + 3000;
  for (let now = 0; now < end; now += frame) {
    const step = script.filter((s) => s.at <= now).at(-1) ?? script[0];
    if (!step) break;
    const cue = step.gesture ? { id: step.at, gesture: step.gesture } : null;
    updatePose(state, rig, {
      mood: step.mood,
      now,
      dt: frame / 1000,
      look: null,
      motion: true,
      cue,
    });
    const current = [
      rig.pose.position.y,
      rig.pose.rotation.y,
      rig.body.rotation.x,
      rig.body.scale.y,
    ];
    if (previous && near(now)) {
      for (const [i, value] of current.entries()) {
        largest = Math.max(largest, Math.abs(value - (previous[i] ?? value)));
      }
    }
    previous = current;
  }
  return largest;
}

describe('Animation des Wesens', () => {
  it('geht beim Wechsel der Stimmung weich über', () => {
    const step = stepAtChanges([
      { at: 0, mood: 'waiting' },
      { at: 1500, mood: 'sleeping' },
      { at: 3500, mood: 'speaking' },
      { at: 5000, mood: 'happy' },
      { at: 5700, mood: 'working' },
      { at: 7000, mood: 'awake' },
    ]);
    expect(step).toBeLessThan(0.03);
  });

  it('blendet Gesten ein und aus', () => {
    const step = stepAtChanges([
      { at: 0, mood: 'awake' },
      { at: 500, mood: 'awake', gesture: 'headshake' },
      { at: 3000, mood: 'awake', gesture: 'nod' },
      { at: 5500, mood: 'thinking', gesture: 'idea' },
    ]);
    expect(step).toBeLessThan(0.03);
  });
});

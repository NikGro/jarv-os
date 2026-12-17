import type { Gesture } from '@jarvos/schema';
import { GESTURE_MS, type GestureCue } from '@/creature/gesture';
import type { Mood } from '@/creature/mood';
import type { Rig } from '@/creature/three/rig';

/** Zustand einer Darstellung zwischen zwei Bildern. Jede Darstellung hat ihren eigenen. */
export interface PoseState {
  mood: Mood;
  moodSince: number;
  /** Aktuelle Werte, die weich ihren Zielen folgen. */
  values: Record<PoseKey, number>;
  nextBlink: number;
  blinkUntil: number;
  /** Die laufende Geste mit ihrem Startzeitpunkt. */
  cue: (GestureCue & { since: number }) | null;
}

const keys = [
  'tilt',
  'lean',
  'lift',
  'squash',
  'gazeX',
  'gazeY',
  'yaw',
  'pitch',
  'eyeOpen',
  'eyeScale',
  'closed',
  'happyEyes',
  'brows',
  'focus',
  'thought',
  'zz',
  'sparkles',
  'bulb',
  'question',
  'sweat',
] as const;
export type PoseKey = (typeof keys)[number];

const neutral: Record<PoseKey, number> = {
  tilt: 0,
  lean: 0,
  lift: 0,
  squash: 0,
  gazeX: 0,
  gazeY: 0,
  yaw: 0,
  pitch: 0,
  eyeOpen: 1,
  eyeScale: 1,
  closed: 0,
  happyEyes: 0,
  brows: 0,
  focus: 0,
  thought: 0,
  zz: 0,
  sparkles: 0,
  bulb: 0,
  question: 0,
  sweat: 0,
};

/** Haltung je Stimmung, als Abweichung von der neutralen Haltung. Das Wesen hat keinen Mund:
 * Es zeigt sich über Augen, Blick und Körper. */
const poses: Record<Mood, Partial<Record<PoseKey, number>>> = {
  awake: {},
  listening: { tilt: 0.14, eyeScale: 1.12, lean: 0.06 },
  thinking: { yaw: 0.22, pitch: 0.16, gazeX: 0.035, gazeY: 0.045, thought: 1, tilt: -0.06 },
  working: { focus: 1, eyeOpen: 0.72, lean: 0.1, pitch: -0.08, gazeY: -0.02 },
  speaking: { eyeScale: 1.04 },
  waiting: { eyeScale: 1.14, lean: 0.08 },
  happy: { eyeOpen: 0, happyEyes: 1, sparkles: 1 },
  worried: { eyeScale: 0.86, brows: 1, sweat: 1, squash: 0.04, gazeY: -0.02 },
  sleeping: { eyeOpen: 0, closed: 1, zz: 1, squash: 0.07, pitch: -0.12 },
};

/** Gesicht und Haltung je Geste; die Bewegung (Nicken, Schütteln, Hüpfer) kommt dazu. */
const gesturePoses: Record<Gesture, Partial<Record<PoseKey, number>>> = {
  idea: {
    eyeOpen: 1,
    eyeScale: 1.28,
    bulb: 1,
    pitch: 0.14,
    gazeY: 0.03,
    closed: 0,
    thought: 0,
    focus: 0,
  },
  nod: { eyeOpen: 0, happyEyes: 1, thought: 0, focus: 0 },
  headshake: { eyeOpen: 0, closed: 1, brows: 1, focus: 0, thought: 0 },
  puzzled: {
    tilt: 0.26,
    brows: 0.75,
    focus: 0,
    eyeScale: 1.1,
    gazeX: -0.03,
    question: 1,
    thought: 0,
  },
};

const GESTURE_S = GESTURE_MS / 1000;
/** Dauer eines Durchgangs der Denkbläschen in Sekunden. */
const THOUGHT_CYCLE_S = 2.4;

/** Größe einer Denkblase im Lauf eines Durchgangs: wächst schnell, bleibt, verblasst. */
function bubbleAt(cycles: number) {
  const phase = cycles - Math.floor(cycles);
  if (phase < 0.12) return phase / 0.12;
  if (phase < 0.7) return 1;
  return 1 - (phase - 0.7) / 0.3;
}

/** Zusätzliche Bewegung einer Geste, `s` Sekunden nach ihrem Beginn. */
function gestureMotion(gesture: Gesture, s: number) {
  const fade = Math.max(0, 1 - s / 1.3);
  switch (gesture) {
    case 'idea':
      return { lift: s < 0.45 ? Math.sin((s / 0.45) * Math.PI) * 0.24 : 0, yaw: 0, pitch: 0 };
    case 'nod':
      return { lift: 0, yaw: 0, pitch: -Math.max(0, Math.sin(s * Math.PI * 4.4)) * 0.2 * fade };
    case 'headshake':
      return { lift: 0, yaw: Math.sin(s * Math.PI * 5.2) * 0.34 * fade, pitch: -0.06 };
    case 'puzzled':
      return { lift: 0, yaw: Math.sin(s * 2.2) * 0.05, pitch: 0 };
  }
}

export function createPoseState(mood: Mood, now: number): PoseState {
  const values = { ...neutral, ...poses[mood] };
  return {
    mood,
    moodSince: now,
    values,
    nextBlink: now + 1500 + Math.random() * 3000,
    blinkUntil: 0,
    cue: null,
  };
}

const smooth = (current: number, target: number, dt: number, speed = 9) =>
  current + (target - current) * (1 - Math.exp(-dt * speed));

export interface FrameInput {
  mood: Mood;
  now: number;
  dt: number;
  /** Blickziel aus dem Zeiger, -1…1; `null` ohne Zeiger. */
  look: { x: number; y: number } | null;
  motion: boolean;
  /** Geste, die gerade laufen soll. */
  cue: GestureCue | null;
}

/** Rechnet die Haltung für das nächste Bild aus und überträgt sie auf das Modell. */
export function updatePose(
  state: PoseState,
  rig: Rig,
  { mood, now, dt, look, motion, cue }: FrameInput,
) {
  if (mood !== state.mood) {
    state.mood = mood;
    state.moodSince = now;
  }
  const target: Record<PoseKey, number> = { ...neutral, ...poses[mood] };
  const t = now / 1000;
  const since = (now - state.moodSince) / 1000;

  // Wach folgt es dem Zeiger in jeder Stimmung; der Blick legt sich über Haltung und Gesten
  const follow = look && mood !== 'sleeping' ? look : null;
  if (!follow && motion && mood === 'awake') {
    // Ohne Zeiger schaut es sich gelegentlich um
    target.yaw = Math.sin(t * 0.37) * 0.22 + Math.sin(t * 0.13) * 0.1;
    target.pitch = Math.sin(t * 0.29) * 0.06;
  } else if (!follow && motion && mood === 'working') {
    // Beim Arbeiten wandern Kopf und Augen konzentriert hin und her
    target.yaw = Math.sin(t * 0.9) * 0.08;
    target.gazeX = Math.sin(t * 0.9) * 0.04;
  }

  // Gesten legen sich für kurze Zeit über die Stimmung
  if (motion && cue && cue.id !== state.cue?.id) state.cue = { ...cue, since: now };
  const gestureTime = state.cue ? (now - state.cue.since) / 1000 : Infinity;
  const gesture = motion && state.cue && gestureTime < GESTURE_S ? state.cue.gesture : null;
  if (gesture) Object.assign(target, gesturePoses[gesture]);
  if (follow) {
    target.yaw += follow.x * 0.45;
    target.pitch -= follow.y * 0.3;
    // Die Augen gehen dem Kopf ein Stück voraus
    target.gazeX += follow.x * 0.04;
    target.gazeY -= follow.y * 0.03;
  }
  const move = gesture ? gestureMotion(gesture, gestureTime) : { lift: 0, yaw: 0, pitch: 0 };

  const values = state.values;
  for (const key of keys) values[key] = motion ? smooth(values[key], target[key], dt) : target[key];

  // Blinzeln
  let blink = 1;
  if (motion && mood !== 'sleeping' && mood !== 'happy' && !gesture) {
    if (now > state.nextBlink) {
      state.blinkUntil = now + 140;
      state.nextBlink = now + 2500 + Math.random() * 4000;
    }
    if (now < state.blinkUntil) blink = 0.1;
  }

  // Atmen, Hüpfen, Wippen, Sprechen
  const breathe = motion ? Math.sin(t * (mood === 'sleeping' ? 1.1 : 1.6)) : 0;
  const breathDepth = mood === 'sleeping' ? 0.035 : 0.014;
  let hop = 0;
  let stretch = 0;
  if (motion && mood === 'happy' && since < 1.4) {
    const phase = (since % 0.7) / 0.7;
    hop = Math.sin(phase * Math.PI) * 0.32;
    stretch = Math.cos(phase * Math.PI * 2) * -0.06;
  }
  let bob = 0;
  if (motion && mood === 'waiting') bob = Math.sin(t * 2.6) * 0.04;
  if (motion && mood === 'working') bob = Math.abs(Math.sin(t * 4.2)) * 0.025;
  // Ohne Mund spricht der Körper: ein kleines, lebendiges Federn im Takt der Worte
  const talk =
    motion && mood === 'speaking'
      ? Math.abs(Math.sin(t * 7.5)) * 0.025 + Math.abs(Math.sin(t * 3.1)) * 0.012
      : 0;

  rig.pose.rotation.z = -values.tilt;
  rig.pose.rotation.x = values.lean;
  rig.pose.rotation.y = values.yaw + move.yaw;
  rig.pose.position.y = values.lift + hop + bob + talk + move.lift;
  rig.body.rotation.x = -(values.pitch + move.pitch);
  const squash = values.squash + breathe * breathDepth + stretch - talk * 0.8;
  rig.body.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
  rig.body.position.y = -squash * 0.9;

  rig.gaze.position.set(values.gazeX, values.gazeY, 0);

  for (const eye of rig.eyes) {
    const open = values.eyeOpen * blink;
    eye.scale.set(values.eyeScale, values.eyeScale * Math.max(open, 0.001), values.eyeScale);
    eye.visible = open > 0.02;
  }
  const show = (
    object: { visible: boolean; scale: { setScalar(n: number): void } },
    amount: number,
  ) => {
    object.visible = amount > 0.03;
    object.scale.setScalar(Math.max(amount, 0.001));
  };
  show(rig.eyesClosed, values.closed);
  show(rig.eyesHappy, values.happyEyes);
  show(rig.brows, values.brows);
  show(rig.focusBrows, values.focus);
  show(rig.sweat, values.sweat);

  // Denkbläschen steigen nacheinander auf, vom kleinsten zum größten, und beginnen von vorn
  rig.thought.forEach((bubble, i) => {
    show(bubble, values.thought * (motion ? bubbleAt(t / THOUGHT_CYCLE_S - i * 0.25) : 1));
  });
  rig.zz.forEach((sprite, i) => {
    const phase = motion ? (t * 0.35 + i * 0.5) % 1 : 0.5;
    sprite.visible = values.zz > 0.03;
    sprite.material.opacity = values.zz * Math.sin(phase * Math.PI);
    sprite.position.set(
      0.62 + i * 0.28 + phase * 0.2,
      rig.peak - 0.15 + i * 0.32 + phase * 0.3,
      0.3,
    );
  });
  rig.sparkles.forEach((sprite, i) => {
    const twinkle = motion ? 0.7 + 0.3 * Math.sin(t * 7 + i * 2) : 1;
    sprite.visible = values.sparkles > 0.03;
    sprite.material.opacity = values.sparkles * twinkle;
    sprite.material.rotation = motion ? t * (i % 2 ? 1.2 : -1) : 0;
  });

  // Die Glühbirne springt mit kleinem Nachfedern auf, das Fragezeichen schwebt
  const pop =
    gesture === 'idea' ? Math.exp(-gestureTime * 4) * Math.sin(gestureTime * 16) * 0.3 : 0;
  rig.bulb.visible = values.bulb > 0.03;
  rig.bulb.material.opacity = Math.min(values.bulb * 1.3, 1);
  rig.bulb.scale.setScalar(0.8 * Math.max(values.bulb, 0.001) * (1 + pop));
  rig.bulb.position.y = rig.peak + 0.4 + (motion ? Math.sin(t * 3) * 0.03 : 0);
  rig.question.visible = values.question > 0.03;
  rig.question.material.opacity = Math.min(values.question * 1.3, 1);
  rig.question.scale.setScalar(0.55 * Math.max(values.question, 0.001));
  rig.question.material.rotation = motion ? Math.sin(t * 2.4) * 0.15 : 0;

  const lift = hop + move.lift;
  rig.shadow.scale.set(1.15 - lift * 0.6, 0.9 - lift * 0.5, 1);
  for (const { uniforms } of rig.fur) uniforms.uTime.value = motion ? t : 0;
}

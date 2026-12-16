import type { Mood } from '../mood.js';
import type { Rig } from './rig.js';

/** Zustand einer Darstellung zwischen zwei Bildern. Jede Darstellung hat ihren eigenen. */
export interface PoseState {
  mood: Mood;
  moodSince: number;
  /** Aktuelle Werte, die weich ihren Zielen folgen. */
  values: Record<PoseKey, number>;
  nextBlink: number;
  blinkUntil: number;
}

const keys = [
  'tilt',
  'lean',
  'lift',
  'squash',
  'yaw',
  'pitch',
  'earLeft',
  'earRight',
  'eyeOpen',
  'eyeScale',
  'closed',
  'happyEyes',
  'brows',
  'smile',
  'frown',
  'open',
  'laugh',
  'oMouth',
  'thought',
  'zz',
  'sparkles',
  'sweat',
] as const;
export type PoseKey = (typeof keys)[number];

const neutral: Record<PoseKey, number> = {
  tilt: 0,
  lean: 0,
  lift: 0,
  squash: 0,
  yaw: 0,
  pitch: 0,
  earLeft: 0,
  earRight: 0,
  eyeOpen: 1,
  eyeScale: 1,
  closed: 0,
  happyEyes: 0,
  brows: 0,
  smile: 1,
  frown: 0,
  open: 0,
  laugh: 0,
  oMouth: 0,
  thought: 0,
  zz: 0,
  sparkles: 0,
  sweat: 0,
};

/** Haltung je Stimmung, als Abweichung von der neutralen Haltung. */
const poses: Record<Mood, Partial<Record<PoseKey, number>>> = {
  awake: {},
  listening: { tilt: 0.14, earLeft: -0.2, earRight: 0.2, eyeScale: 1.1, lean: 0.06 },
  thinking: { yaw: 0.25, pitch: 0.2, smile: 0, oMouth: 1, thought: 1, tilt: -0.06 },
  speaking: { smile: 0, open: 1 },
  waiting: { eyeScale: 1.12, lean: 0.08 },
  happy: {
    eyeOpen: 0,
    happyEyes: 1,
    smile: 0,
    laugh: 1,
    sparkles: 1,
    earLeft: -0.15,
    earRight: 0.15,
  },
  worried: {
    earLeft: 0.55,
    earRight: -0.55,
    eyeScale: 0.88,
    brows: 1,
    smile: 0,
    frown: 1,
    sweat: 1,
    squash: 0.04,
  },
  sleeping: {
    eyeOpen: 0,
    closed: 1,
    smile: 0,
    oMouth: 0.7,
    zz: 1,
    earLeft: 0.3,
    earRight: -0.3,
    squash: 0.07,
    pitch: -0.12,
  },
};

export function createPoseState(mood: Mood, now: number): PoseState {
  const values = { ...neutral, ...poses[mood] };
  return {
    mood,
    moodSince: now,
    values,
    nextBlink: now + 1500 + Math.random() * 3000,
    blinkUntil: 0,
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
}

/** Rechnet die Haltung für das nächste Bild aus und überträgt sie auf das Modell. */
export function updatePose(
  state: PoseState,
  rig: Rig,
  { mood, now, dt, look, motion }: FrameInput,
) {
  if (mood !== state.mood) {
    state.mood = mood;
    state.moodSince = now;
  }
  const target: Record<PoseKey, number> = { ...neutral, ...poses[mood] };
  const t = now / 1000;
  const since = (now - state.moodSince) / 1000;

  if (look && (mood === 'awake' || mood === 'waiting' || mood === 'listening')) {
    target.yaw = look.x * 0.45;
    target.pitch = -look.y * 0.3;
  } else if (motion && mood === 'awake') {
    // Ohne Zeiger schaut es sich gelegentlich um
    target.yaw = Math.sin(t * 0.37) * 0.22 + Math.sin(t * 0.13) * 0.1;
    target.pitch = Math.sin(t * 0.29) * 0.06;
  }

  const values = state.values;
  for (const key of keys) values[key] = motion ? smooth(values[key], target[key], dt) : target[key];

  // Blinzeln
  let blink = 1;
  if (motion && mood !== 'sleeping' && mood !== 'happy') {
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
  const bob = motion && mood === 'waiting' ? Math.sin(t * 2.6) * 0.04 : 0;
  const talk = motion && mood === 'speaking' ? 0.45 + 0.55 * Math.abs(Math.sin(t * 9.5)) : 1;

  rig.pose.rotation.z = -values.tilt;
  rig.pose.rotation.x = values.lean;
  rig.pose.rotation.y = values.yaw;
  rig.pose.position.y = values.lift + hop + bob;
  rig.body.rotation.x = -values.pitch;
  const squash = values.squash + breathe * breathDepth + stretch;
  rig.body.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
  rig.body.position.y = -squash * 0.9;

  rig.earLeft.rotation.z = 0.32 + values.earLeft + (motion ? Math.sin(t * 2.1) * 0.03 : 0);
  rig.earRight.rotation.z = -0.32 + values.earRight - (motion ? Math.sin(t * 2.1 + 1) * 0.03 : 0);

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
  show(rig.mouthSmile, values.smile);
  show(rig.mouthFrown, values.frown);
  show(rig.mouthLaugh, values.laugh);
  show(rig.mouthO, values.oMouth);
  rig.mouthOpen.visible = values.open > 0.03;
  rig.mouthOpen.scale.set(values.open, values.open * talk * 0.85, 1);
  show(rig.sweat, values.sweat);

  rig.thought.forEach((bubble, i) => {
    const pulse = motion ? 1 + Math.sin(t * 4 - i * 0.8) * 0.15 : 1;
    show(bubble, values.thought * pulse);
  });
  rig.zz.forEach((sprite, i) => {
    const phase = motion ? (t * 0.35 + i * 0.5) % 1 : 0.5;
    sprite.visible = values.zz > 0.03;
    sprite.material.opacity = values.zz * Math.sin(phase * Math.PI);
    sprite.position.set(0.72 + i * 0.28 + phase * 0.2, 0.9 + i * 0.32 + phase * 0.3, 0.3);
  });
  rig.sparkles.forEach((sprite, i) => {
    const twinkle = motion ? 0.7 + 0.3 * Math.sin(t * 7 + i * 2) : 1;
    sprite.visible = values.sparkles > 0.03;
    sprite.material.opacity = values.sparkles * twinkle;
    sprite.material.rotation = motion ? t * (i % 2 ? 1.2 : -1) : 0;
  });

  rig.shadow.scale.set(1.15 - hop * 0.6, 0.9 - hop * 0.5, 1);
  for (const { uniforms } of rig.fur) uniforms.uTime.value = motion ? t : 0;
}

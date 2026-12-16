import type { AccountState, JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';

/**
 * Die Stimmungen des Wesens (Kapitel 5, „Zustände“). Sie folgen deterministisch dem,
 * was gerade passiert; das Modell entscheidet nichts davon.
 */
export const moods = [
  'awake',
  'listening',
  'thinking',
  'speaking',
  'waiting',
  'happy',
  'worried',
  'sleeping',
] as const;
export type Mood = (typeof moods)[number];

/** So lange freut sich das Wesen über eine fertige Antwort. */
export const HAPPY_MS = 3500;
/** Ohne Bedienung und ohne laufende Arbeit schläft das Wesen nach dieser Zeit ein. */
export const SLEEP_AFTER_MS = 5 * 60_000;

export interface MoodInput {
  objects: ObjectMap;
  online: boolean;
  account: AccountState | undefined;
  /** Der Nutzer schreibt gerade etwas. */
  typing: boolean;
  /** Letzte Bedienung (Zeiger, Tastatur), in Millisekunden. */
  lastActivity: number;
  now: number;
}

function latestAgentMessage(objects: ObjectMap): JarvObject<'message'> | undefined {
  return objectsOfKind(objects, 'message')
    .filter((m) => m.data.role === 'agent')
    .reduce<JarvObject<'message'> | undefined>(
      (latest, m) => (!latest || m.updatedAt > latest.updatedAt ? m : latest),
      undefined,
    );
}

/** Leitet die Stimmung aus dem Zustand ab, wichtigstes zuerst. */
export function deriveMood({
  objects,
  online,
  account,
  typing,
  lastActivity,
  now,
}: MoodInput): Mood {
  if (!online) return 'worried';
  const streaming = objectsOfKind(objects, 'message').find((m) => m.data.status === 'streaming');
  if (streaming) return streaming.data.text ? 'speaking' : 'thinking';
  if (typing) return 'listening';

  const last = latestAgentMessage(objects);
  if (last?.data.status === 'done' && now - Date.parse(last.updatedAt) < HAPPY_MS) return 'happy';
  if (last?.data.status === 'error') return 'worried';
  if (account === 'missing' || account === 'rejected') return 'waiting';
  if (last?.data.status === 'done' && last.data.choices.length > 0) return 'waiting';
  if (now - lastActivity > SLEEP_AFTER_MS) return 'sleeping';
  return 'awake';
}

/** Wann sich die Stimmung ohne neues Ereignis von selbst ändert (Freude endet, Schlaf beginnt). */
export function nextMoodChange({ objects, lastActivity, now }: MoodInput): number {
  const last = latestAgentMessage(objects);
  const candidates = [lastActivity + SLEEP_AFTER_MS];
  if (last?.data.status === 'done') candidates.push(Date.parse(last.updatedAt) + HAPPY_MS);
  return Math.min(...candidates.filter((at) => at > now), Number.POSITIVE_INFINITY);
}

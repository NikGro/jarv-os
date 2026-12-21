import type { AccountState, ClientObject, ClientObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';

/**
 * Die Stimmungen des Wesens (Kapitel 5, „Zustände“). Sie folgen deterministisch dem,
 * was gerade passiert; das Modell entscheidet nichts davon.
 */
export const moods = [
  'awake',
  'loading',
  'listening',
  'thinking',
  'working',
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
  objects: ClientObjectMap;
  online: boolean;
  connecting?: boolean;
  account: AccountState | undefined;
  /** Der Nutzer schreibt gerade etwas. */
  typing: boolean;
  /** Letzte Bedienung (Zeiger, Tastatur), in Millisekunden. */
  lastActivity: number;
  now: number;
}

function latestAgentMessage(objects: ClientObjectMap): ClientObject<'message'> | undefined {
  return objectsOfKind(objects, 'message')
    .filter((m) => m.data.role === 'agent')
    .reduce<ClientObject<'message'> | undefined>(
      (latest, m) => (!latest || m.updatedAt > latest.updatedAt ? m : latest),
      undefined,
    );
}

/** Stimmung, solange eine Antwort entsteht: nachdenken, mit Werkzeugen arbeiten, schreiben. */
function replyMood({ phase, text }: ClientObject<'message'>['data']): Mood {
  if (phase === 'working') return 'working';
  if (phase === 'writing' || (phase === null && text)) return 'speaking';
  return 'thinking';
}

/** Leitet die Stimmung aus dem Zustand ab, wichtigstes zuerst. */
export function deriveMood({
  objects,
  online,
  connecting,
  account,
  typing,
  lastActivity,
  now,
}: MoodInput): Mood {
  if (connecting) return 'loading';
  if (!online) return 'worried';
  const streaming = objectsOfKind(objects, 'message').find((m) => m.data.status === 'streaming');
  if (streaming) return replyMood(streaming.data);
  if (
    objectsOfKind(objects, 'job').some(
      ({ data }) => data.state === 'running' && (data.type === 'agent' || data.type === 'process'),
    )
  )
    return 'working';
  if (typing) return 'listening';

  const last = latestAgentMessage(objects);
  if (last?.data.status === 'done' && now - Date.parse(last.updatedAt) < HAPPY_MS) return 'happy';
  if (last?.data.status === 'error' && now - Date.parse(last.updatedAt) < HAPPY_MS)
    return 'worried';
  if (account === 'missing' || account === 'rejected') return 'waiting';
  if (last?.data.status === 'done' && last.data.choices.length > 0) return 'waiting';
  if (now - lastActivity >= SLEEP_AFTER_MS) return 'sleeping';
  return 'awake';
}

/** Wann sich die Stimmung ohne neues Ereignis von selbst ändert (Freude endet, Schlaf beginnt). */
export function nextMoodChange({ objects, lastActivity, now }: MoodInput): number {
  const last = latestAgentMessage(objects);
  const candidates = [lastActivity + SLEEP_AFTER_MS];
  if (last?.data.status === 'done' || last?.data.status === 'error')
    candidates.push(Date.parse(last.updatedAt) + HAPPY_MS);
  return Math.min(...candidates.filter((at) => at > now), Number.POSITIVE_INFINITY);
}

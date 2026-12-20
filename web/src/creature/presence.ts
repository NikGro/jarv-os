import type { ConnectionStatus } from '@jarvos/sdk';
import type { Mood } from '@/creature/mood';

/** Wie der Statuspunkt neben dem Namen aussieht. */
export type PresenceTone = 'ready' | 'busy' | 'attention' | 'asleep' | 'trouble' | 'connecting';

/** Was der Statuspunkt zeigt: ohne Verbindung die Verbindung, sonst die Stimmung des Wesens. */
export type Presence =
  | { kind: 'connection'; status: Exclude<ConnectionStatus, 'online'>; tone: PresenceTone }
  | { kind: 'mood'; mood: Mood; tone: PresenceTone };

const moodTones: Record<Mood, PresenceTone> = {
  awake: 'ready',
  loading: 'connecting',
  happy: 'ready',
  listening: 'busy',
  thinking: 'busy',
  working: 'busy',
  speaking: 'busy',
  waiting: 'attention',
  sleeping: 'asleep',
  worried: 'trouble',
};

export function presenceOf(status: ConnectionStatus, mood: Mood): Presence {
  if (status === 'online') return { kind: 'mood', mood, tone: moodTones[mood] };
  return { kind: 'connection', status, tone: status === 'connecting' ? 'connecting' : 'trouble' };
}

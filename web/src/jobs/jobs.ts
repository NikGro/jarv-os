import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import {
  Bot,
  RefreshCw,
  HeartPulse,
  ListChecks,
  Sparkles,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';

export type Job = JarvObject<'job'>;

/** Was läuft zuerst, sonst das Neueste oben. */
function byState(a: Job, b: Job): number {
  return (
    Number(b.data.state === 'running') - Number(a.data.state === 'running') ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

/** Die Jobs aller Gespräche, auch die der Wächter, z. B. für den Arbeitsplatz. */
export function allJobs(objects: ObjectMap): Job[] {
  return objectsOfKind(objects, 'job').sort(byState);
}

/** Das Bild je Art eines Jobs oder Wächters. */
export const JOB_ICONS: Record<string, LucideIcon | undefined> = {
  agent: Bot,
  process: SquareTerminal,
  learning: Sparkles,
  sync: RefreshCw,
  tasks: ListChecks,
  event: HeartPulse,
};

import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';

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

/** Helfer und Prozesse eines Gesprächs; Wächter stehen nur im Arbeitsplatz. */
export function jobsOf(objects: ObjectMap, conversationId: string): Job[] {
  return objectsOfKind(objects, 'job')
    .filter((job) => job.data.conversationId === conversationId && job.data.type !== 'watcher')
    .sort(byState);
}

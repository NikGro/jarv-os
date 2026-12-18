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

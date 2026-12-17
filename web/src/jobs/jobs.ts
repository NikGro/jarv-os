import type { JarvObject, ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';

export type Job = JarvObject<'job'>;

/** Die Jobs eines Gesprächs: was läuft zuerst, sonst das Neueste oben. */
export function jobsOf(objects: ObjectMap, conversationId: string): Job[] {
  return objectsOfKind(objects, 'job')
    .filter((job) => job.data.conversationId === conversationId)
    .sort(
      (a, b) =>
        Number(b.data.state === 'running') - Number(a.data.state === 'running') ||
        b.createdAt.localeCompare(a.createdAt),
    );
}

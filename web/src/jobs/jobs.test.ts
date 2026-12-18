import type { JarvObject, JobState, ObjectMap } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { allJobs, jobsOf } from './jobs';

function job(
  id: string,
  conversationId: string,
  state: JobState,
  createdAt: string,
  type: 'process' | 'watcher' = 'process',
) {
  return {
    id,
    kind: 'job',
    rev: 1,
    createdAt,
    updatedAt: createdAt,
    data: {
      conversationId,
      type,
      watcher: type === 'watcher' ? ('learning' as const) : null,
      title: id,
      detail: '',
      state,
      output: '',
      endedAt: null,
    },
  } satisfies JarvObject<'job'>;
}

describe('jobsOf', () => {
  it('zeigt die Jobs eines Gesprächs, laufende zuerst, sonst das Neueste oben', () => {
    const objects: ObjectMap = Object.fromEntries(
      [
        job('alt', 'c1', 'done', '2026-01-01T10:00:00Z'),
        job('läuft', 'c1', 'running', '2026-01-01T09:00:00Z'),
        job('neu', 'c1', 'failed', '2026-01-01T11:00:00Z'),
        job('fremd', 'c2', 'running', '2026-01-01T12:00:00Z'),
        job('wächter', 'c1', 'done', '2026-01-01T13:00:00Z', 'watcher'),
      ].map((j) => [j.id, j]),
    );
    expect(jobsOf(objects, 'c1').map((j) => j.id)).toEqual(['läuft', 'neu', 'alt']);
    expect(allJobs(objects).map((j) => j.id)).toEqual(['fremd', 'läuft', 'wächter', 'neu', 'alt']);
  });
});

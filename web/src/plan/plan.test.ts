import { describe, expect, it } from 'vitest';
import { planOf, RECENT_DONE, type Task } from './plan';

let clock = 0;
function task(title: string, data: Partial<Task['data']> = {}): Task {
  clock += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 0, clock)).toISOString();
  return {
    id: title,
    kind: 'task',
    rev: 1,
    createdAt: at,
    updatedAt: at,
    data: { title, done: false, notes: '', mode: 'together', owner: 'anna', ...data },
  };
}

describe('planOf', () => {
  it('zeigt Offenes in der Reihenfolge, in der es dazukam', () => {
    const plan = planOf([task('erst'), task('fertig', { done: true }), task('dann')]);
    expect(plan.open.map((t) => t.id)).toEqual(['erst', 'dann']);
    expect(plan.done.map((t) => t.id)).toEqual(['fertig']);
  });

  it('zeigt nur die zuletzt erledigten, jüngste zuerst', () => {
    const done = Array.from({ length: RECENT_DONE + 2 }, (_, i) =>
      task(`schritt ${String(i)}`, { done: true }),
    );
    const ids = planOf(done).done.map((t) => t.id);
    expect(ids).toEqual(
      done
        .slice(-RECENT_DONE)
        .reverse()
        .map((t) => t.id),
    );
  });
});

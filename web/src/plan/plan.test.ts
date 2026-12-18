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
    data: {
      title,
      done: false,
      due: null,
      assignee: 'agent',
      notes: '',
      owner: 'anna',
      ...data,
    },
  };
}

describe('planOf', () => {
  it('trennt Agent und Person und sortiert Offenes nach Fälligkeit', () => {
    const plan = planOf([
      task('später'),
      task('morgen', { due: '2026-12-18' }),
      task('heute', { due: '2026-12-17' }),
      task('Müll', { assignee: 'user' }),
    ]);
    expect(plan.agent.open.map((t) => t.id)).toEqual(['heute', 'morgen', 'später']);
    expect(plan.user.open.map((t) => t.id)).toEqual(['Müll']);
  });

  it('zeigt nur die letzten erledigten Schritte, ältester zuerst', () => {
    const done = Array.from({ length: RECENT_DONE + 2 }, (_, i) =>
      task(`schritt ${String(i)}`, { done: true }),
    );
    const ids = planOf(done).agent.done.map((t) => t.id);
    expect(ids).toEqual(done.slice(-RECENT_DONE).map((t) => t.id));
  });
});

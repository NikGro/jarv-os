import { describe, expect, it } from 'vitest';
import { Store } from './store.js';
import { DONE_TASK_TTL_MS, TaskSweeper } from './tasks.js';

describe('TaskSweeper', () => {
  it('räumt nur Aufgaben weg, die seit einer Stunde erledigt sind', () => {
    let now = new Date('2026-01-01T10:00:00Z');
    const store = new Store(':memory:', () => now);
    const create = (title: string, done: boolean) =>
      store.dispatch({ type: 'object.create', kind: 'task', data: { title, done } }, 'user').id;
    const open = create('offen', false);
    const done = create('erledigt', true);
    const sweeper = new TaskSweeper(store, () => now);

    now = new Date(now.getTime() + DONE_TASK_TTL_MS - 1000);
    sweeper.sweep();
    expect(store.get(done)).toBeDefined();

    now = new Date(now.getTime() + 2000);
    sweeper.sweep();
    expect(store.get(done)).toBeUndefined();
    expect(store.get(open)).toBeDefined();
    store.close();
  });
});

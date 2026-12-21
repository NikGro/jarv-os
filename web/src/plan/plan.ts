import type { ClientObject } from '@jarvos/schema';

export type Task = ClientObject<'task'>;

/** Der Plan: was offen ist und die zuletzt erledigten Aufgaben. */
export interface PlanState {
  open: Task[];
  done: Task[];
}

/** Wie viele erledigte Aufgaben der Plan noch zeigt. */
export const RECENT_DONE = 5;

/** Offenes in der Reihenfolge, in der es dazukam; Erledigtes, das jüngste zuerst. */
export function planOf(tasks: readonly Task[]): PlanState {
  return {
    open: tasks
      .filter((task) => task.data.status !== 'closed')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    done: tasks
      .filter((task) => task.data.status === 'closed')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, RECENT_DONE),
  };
}

import type { JarvObject } from '@jarvos/schema';

export type Task = JarvObject<'task'>;

/** Eine Spalte des Plans: was erledigt ist (die letzten Schritte) und was noch ansteht. */
export interface PlanTrack {
  done: Task[];
  open: Task[];
}

/** Wie viele erledigte Schritte der Plan je Spalte noch zeigt. */
export const RECENT_DONE = 3;

function byDue(a: Task, b: Task): number {
  return (
    (a.data.due ?? '9999').localeCompare(b.data.due ?? '9999') ||
    a.createdAt.localeCompare(b.createdAt)
  );
}

function track(tasks: Task[]): PlanTrack {
  return {
    done: tasks
      .filter((task) => task.data.done)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, RECENT_DONE)
      .reverse(),
    open: tasks.filter((task) => !task.data.done).sort(byDue),
  };
}

/**
 * Der Plan als Zeitleiste: oben das zuletzt Erledigte, darunter, was als Nächstes kommt
 * (nach Fälligkeit). Getrennt nach dem, was der Agent selbst tut, und dem, was bei der
 * Person liegt.
 */
export function planOf(tasks: readonly Task[]): { agent: PlanTrack; user: PlanTrack } {
  return {
    agent: track(tasks.filter((task) => task.data.assignee === 'agent')),
    user: track(tasks.filter((task) => task.data.assignee === 'user')),
  };
}

import type { MessageKey } from '@jarvos/i18n';
import type { JarvObject } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton, ErrorNote } from '../components.js';
import { daysFromToday } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useJarvState } from '../jarv.js';
import { useAction } from '../useAction.js';
import { TaskItem } from '../widgets/TaskItem.js';

type Task = JarvObject<'task'>;
type Group = 'overdue' | 'today' | 'week' | 'later' | 'someday';

const groupKeys: Record<Group, MessageKey> = {
  overdue: 'tasks.group.overdue',
  today: 'tasks.group.today',
  week: 'tasks.group.week',
  later: 'tasks.group.later',
  someday: 'tasks.group.someday',
};

function groupOf(task: Task): Group {
  if (!task.data.due) return 'someday';
  const days = daysFromToday(task.data.due);
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days <= 7) return 'week';
  return 'later';
}

function byDue(a: Task, b: Task): number {
  return (
    (a.data.due ?? '9999').localeCompare(b.data.due ?? '9999') ||
    a.createdAt.localeCompare(b.createdAt)
  );
}

function NewTaskForm() {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    setTitle('');
    setDue('');
    void run({ type: 'object.create', kind: 'task', data: { title: value, due: due || null } });
  };

  return (
    <>
      <form className="add-form task-form" onSubmit={submit}>
        <input
          value={title}
          placeholder={t('tasks.add.placeholder')}
          aria-label={t('tasks.add.placeholder')}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
        />
        <input
          type="date"
          value={due}
          aria-label={t('tasks.field.due')}
          title={t('tasks.field.due')}
          onChange={(e) => {
            setDue(e.target.value);
          }}
        />
        <button
          type="submit"
          className="round-button accent"
          aria-label={t('common.add')}
          disabled={!title.trim()}
        >
          <Icon name="plus" />
        </button>
      </form>
      <ErrorNote error={error} />
    </>
  );
}

export function Tasks({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { run } = useAction();
  const [showDone, setShowDone] = useState(false);
  const tasks = objectsOfKind(objects, 'task');
  const open = tasks.filter((task) => !task.data.done).sort(byDue);
  const done = tasks
    .filter((task) => task.data.done)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const groups = (Object.keys(groupKeys) as Group[])
    .map((group) => [group, open.filter((task) => groupOf(task) === group)] as const)
    .filter(([, items]) => items.length > 0);

  return (
    <div className="page">
      <header className="view-header">
        <h1>{t('tasks.title')}</h1>
        <span className="muted">{t('tasks.open', { count: open.length })}</span>
      </header>
      <NewTaskForm />

      {open.length === 0 && <p className="muted empty-state">{t('tasks.empty')}</p>}

      {groups.map(([group, items]) => (
        <section key={group} className={`task-group ${group}`}>
          <h2>
            {t(groupKeys[group])}
            <span className="count">{items.length}</span>
          </h2>
          <ul className="task-list">
            {items.map((task) => (
              <TaskItem key={task.id} task={task} creatureName={creatureName} />
            ))}
          </ul>
        </section>
      ))}

      {done.length > 0 && (
        <section className="task-group done">
          <header className="group-header">
            <button
              type="button"
              className="group-toggle"
              aria-expanded={showDone}
              onClick={() => {
                setShowDone(!showDone);
              }}
            >
              <Icon name="chevron" size={16} className={showDone ? 'rotated' : ''} />
              {t('tasks.group.done')}
              <span className="count">{done.length}</span>
            </button>
            <ConfirmButton
              label={t('tasks.clear_done')}
              showLabel
              onConfirm={() => {
                for (const task of done) void run({ type: 'object.delete', id: task.id });
              }}
            />
          </header>
          {showDone && (
            <ul className="task-list">
              {done.map((task) => (
                <TaskItem key={task.id} task={task} creatureName={creatureName} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

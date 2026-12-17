import type { MessageKey } from '@jarvos/i18n';
import type { JarvObject } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { ChevronRight, Plus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { EmptyState, Page, PageHeader } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { daysFromToday } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';
import { TaskItem } from '@/widgets/TaskItem';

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
      <form className="flex items-center gap-2" onSubmit={submit}>
        <Input
          value={title}
          className="rounded-full px-4"
          placeholder={t('tasks.add.placeholder')}
          aria-label={t('tasks.add.placeholder')}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
        />
        <Input
          type="date"
          value={due}
          className="w-auto shrink-0 rounded-full max-sm:w-11 max-sm:px-2.5"
          aria-label={t('tasks.field.due')}
          title={t('tasks.field.due')}
          onChange={(e) => {
            setDue(e.target.value);
          }}
        />
        <Button
          type="submit"
          size="icon"
          className="rounded-full"
          aria-label={t('common.add')}
          title={t('common.add')}
          disabled={!title.trim()}
        >
          <Plus />
        </Button>
      </form>
      <ErrorNote error={error} />
    </>
  );
}

function GroupTitle({ children, count }: { children: React.ReactNode; count: number }) {
  return (
    <span className="flex items-center gap-2 text-sm font-semibold">
      {children}
      <span className="font-normal text-muted-foreground">{count}</span>
    </span>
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
    <Page>
      <PageHeader title={t('tasks.title')}>
        <span className="text-sm text-muted-foreground">
          {t('tasks.open', { count: open.length })}
        </span>
      </PageHeader>
      <NewTaskForm />

      {open.length === 0 && <EmptyState>{t('tasks.empty')}</EmptyState>}

      {groups.map(([group, items]) => (
        <section key={group} className="grid gap-2">
          <h2 className={cn(group === 'overdue' && 'text-destructive')}>
            <GroupTitle count={items.length}>{t(groupKeys[group])}</GroupTitle>
          </h2>
          <ul className="grid gap-2">
            {items.map((task) => (
              <TaskItem key={task.id} task={task} creatureName={creatureName} />
            ))}
          </ul>
        </section>
      ))}

      {done.length > 0 && (
        <section className="grid gap-2">
          <header className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2"
              aria-expanded={showDone}
              onClick={() => {
                setShowDone(!showDone);
              }}
            >
              <ChevronRight className={cn('transition-transform', showDone && 'rotate-90')} />
              <GroupTitle count={done.length}>{t('tasks.group.done')}</GroupTitle>
            </Button>
            <ConfirmButton
              label={t('tasks.clear_done')}
              showLabel
              onConfirm={() => {
                for (const task of done) void run({ type: 'object.delete', id: task.id });
              }}
            />
          </header>
          {showDone && (
            <ul className="grid gap-2">
              {done.map((task) => (
                <TaskItem key={task.id} task={task} creatureName={creatureName} />
              ))}
            </ul>
          )}
        </section>
      )}
    </Page>
  );
}

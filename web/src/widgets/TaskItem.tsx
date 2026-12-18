import type { JarvObject } from '@jarvos/schema';
import { CalendarDays, ChevronDown, NotebookText } from 'lucide-react';
import { useId, useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Segmented } from '@/components/segmented';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { daysFromToday, formatDue } from '@/format';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';

type Task = JarvObject<'task'>;
type TaskChanges = Partial<Task['data']>;

function dueTone(task: Task): string {
  if (!task.data.due || task.data.done) return 'text-muted-foreground';
  const days = daysFromToday(task.data.due);
  if (days < 0) return 'bg-destructive/12 text-destructive';
  if (days === 0) return 'bg-warning/15 text-warning';
  return 'text-muted-foreground';
}

function TaskDetails({
  task,
  creatureName,
  update,
  remove,
}: {
  task: Task;
  creatureName: string;
  update: (changes: TaskChanges) => void;
  remove: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  // Entwürfe sind `null`, solange nichts bearbeitet wird; dann gilt der aktuelle Stand,
  // auch wenn er gerade von einem anderen Gerät kommt.
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);

  return (
    <div className="grid gap-3 border-t px-4 pt-3 pb-4">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>{t('tasks.field.title')}</Label>
        <Input
          id={`${id}-title`}
          value={titleDraft ?? task.data.title}
          onChange={(e) => {
            setTitleDraft(e.target.value);
          }}
          onBlur={() => {
            const next = titleDraft?.trim();
            if (next && next !== task.data.title) update({ title: next });
            setTitleDraft(null);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-due`}>{t('tasks.field.due')}</Label>
          <div className="flex items-center gap-1">
            <Input
              id={`${id}-due`}
              type="date"
              className="w-auto"
              value={task.data.due ?? ''}
              onChange={(e) => {
                update({ due: e.target.value || null });
              }}
            />
            {task.data.due && (
              <Button
                variant="link"
                size="sm"
                onClick={() => {
                  update({ due: null });
                }}
              >
                {t('tasks.due.clear')}
              </Button>
            )}
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label>{t('tasks.field.assignee')}</Label>
          <Segmented
            label={t('tasks.field.assignee')}
            value={task.data.assignee}
            options={[
              { value: 'user', label: t('tasks.assignee.user') },
              { value: 'agent', label: creatureName },
            ]}
            onChange={(assignee) => {
              update({ assignee });
            }}
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-notes`}>{t('tasks.field.notes')}</Label>
        <Textarea
          id={`${id}-notes`}
          value={notesDraft ?? task.data.notes}
          rows={3}
          placeholder={t('tasks.notes.placeholder')}
          onChange={(e) => {
            setNotesDraft(e.target.value);
          }}
          onBlur={() => {
            if (notesDraft !== null && notesDraft !== task.data.notes)
              update({ notes: notesDraft });
            setNotesDraft(null);
          }}
        />
      </div>
      <div className="flex justify-end">
        <ConfirmButton label={t('tasks.delete')} showLabel onConfirm={remove} />
      </div>
    </div>
  );
}

/** Eine Aufgabe: abhaken, Fälligkeit sehen, aufklappen zum Bearbeiten. */
export function TaskItem({ task, creatureName }: { task: Task; creatureName: string }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const [open, setOpen] = useState(false);
  const { id, data } = task;
  const update = (changes: TaskChanges) => void run({ type: 'object.update', id, changes });

  return (
    <li className={cn('rounded-2xl border bg-card transition-colors', open && 'bg-secondary')}>
      <div className="flex items-center gap-3 py-1 pr-2 pl-4">
        <Checkbox
          checked={data.done}
          aria-label={data.title}
          onCheckedChange={() => {
            update({ done: !data.done });
          }}
        />
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-2 text-left outline-none"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span
            className={cn('min-w-0 break-words', data.done && 'text-muted-foreground line-through')}
          >
            {data.title}
          </span>
          {data.due && (
            <Badge variant="secondary" className={dueTone(task)}>
              <CalendarDays />
              {formatDue(data.due, locale)}
            </Badge>
          )}
          {data.assignee === 'agent' && (
            <Badge variant="soft">{t('tasks.assignee.agent', { name: creatureName })}</Badge>
          )}
          {data.notes && (
            <Badge
              variant="secondary"
              className="text-muted-foreground"
              title={t('tasks.field.notes')}
            >
              <NotebookText />
            </Badge>
          )}
        </button>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </div>
      {open && (
        <TaskDetails
          task={task}
          creatureName={creatureName}
          update={update}
          remove={() => void run({ type: 'object.delete', id })}
        />
      )}
      <ErrorNote error={error} className="px-4 pb-2" />
    </li>
  );
}

import type { JarvObject, TaskMode } from '@jarvos/schema';
import { Bot, ChevronDown, Hourglass, MessagesSquare, type LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';

type Task = JarvObject<'task'>;

/** Wer an einer offenen Aufgabe arbeitet, als kleines Symbol vor dem Pfeil. */
const modeIcons: Record<TaskMode, LucideIcon> = {
  together: MessagesSquare,
  background: Bot,
  waiting: Hourglass,
};
type TaskChanges = Partial<Task['data']>;

/** Aufgeklappt: Bezeichnung und Inhalt in voller Länge, direkt bearbeitbar. */
function TaskDetails({
  task,
  update,
  remove,
}: {
  task: Task;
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
        <Textarea
          id={`${id}-title`}
          className="min-h-0 resize-none"
          rows={1}
          value={titleDraft ?? task.data.title}
          onChange={(e) => {
            setTitleDraft(e.target.value.replace(/\n/g, ' '));
          }}
          onBlur={() => {
            const next = titleDraft?.trim();
            if (next && next !== task.data.title) update({ title: next });
            setTitleDraft(null);
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-notes`}>{t('tasks.field.notes')}</Label>
        <Textarea
          id={`${id}-notes`}
          value={notesDraft ?? task.data.notes}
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

/** Eine Aufgabe: abhaken, Inhalt kurz sehen, aufklappen für alles und zum Bearbeiten. */
export function TaskItem({ task }: { task: Task }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [open, setOpen] = useState(false);
  const { id, data } = task;
  const ModeIcon = modeIcons[data.mode];
  const update = (changes: TaskChanges) => void run({ type: 'object.update', id, changes });

  return (
    <li className={cn('rounded-2xl border bg-card transition-colors', open && 'bg-secondary')}>
      <div className="flex items-start gap-3 px-4 py-1">
        <Checkbox
          className="mt-2.5"
          checked={data.done}
          aria-label={data.title}
          onCheckedChange={() => {
            update({ done: !data.done });
          }}
        />
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 rounded-lg py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span
              className={cn(
                'line-clamp-2 break-words',
                data.done && 'text-muted-foreground line-through',
              )}
            >
              {data.title}
            </span>
            {data.notes && !open && (
              <span className="line-clamp-2 text-sm break-words whitespace-pre-line text-muted-foreground">
                {data.notes}
              </span>
            )}
          </span>
          {!data.done && (
            <ModeIcon
              className={cn(
                'mt-1 size-4 shrink-0',
                data.mode === 'together' ? 'text-muted-foreground' : 'text-primary',
              )}
              role="img"
              aria-label={t(`tasks.mode.${data.mode}`)}
            >
              <title>{t(`tasks.mode.${data.mode}`)}</title>
            </ModeIcon>
          )}
          <ChevronDown
            className={cn(
              'mt-1 size-4 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
      </div>
      {open && (
        <TaskDetails
          task={task}
          update={update}
          remove={() => void run({ type: 'object.delete', id })}
        />
      )}
      <ErrorNote error={error} className="px-4 pb-2" />
    </li>
  );
}

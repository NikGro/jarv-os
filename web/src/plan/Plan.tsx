import { objectsOfKind } from '@jarvos/sdk';
import { CalendarDays, Check } from 'lucide-react';
import { useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { daysFromToday, formatDue } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';
import { planOf, type PlanTrack, type Task } from './plan';

/** Höchstzahl der Punkte im Knopf; mehr Schritte zeigt das Panel. */
const BUTTON_DOTS = 6;

/** Ein Schritt der Zeitleiste: Punkt zum Abhaken, Titel, Fälligkeit. */
function Step({ task, current }: { task: Task; current: boolean }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const { id, data } = task;
  const overdue = !data.done && data.due !== null && daysFromToday(data.due) < 0;
  return (
    <li className="group/step relative grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-x-3 py-1.5 after:absolute after:top-[calc(2rem+3px)] after:-bottom-[calc(0.5rem-3px)] after:left-[11px] after:w-0.5 after:rounded-full after:bg-border last:after:hidden">
      <button
        type="button"
        aria-label={t(data.done ? 'plan.mark_open' : 'plan.mark_done', { title: data.title })}
        aria-pressed={data.done}
        className={cn(
          'mt-0.5 grid size-6 place-items-center rounded-full border-2 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          data.done
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-muted-foreground/40 hover:border-primary',
          current && 'border-primary',
        )}
        onClick={() => void run({ type: 'object.update', id, changes: { done: !data.done } })}
      >
        {data.done ? (
          <Check className="size-3.5" strokeWidth={3} />
        ) : (
          current && <span className="size-2 animate-pulse rounded-full bg-primary" />
        )}
      </button>
      <div className="grid gap-1 pt-0.5">
        <span
          className={cn(
            'text-sm break-words',
            data.done && 'text-muted-foreground line-through',
            current && 'font-medium',
          )}
        >
          {data.title}
        </span>
        {data.due && !data.done && (
          <Badge
            variant="secondary"
            className={cn('w-fit', overdue ? 'text-destructive' : 'text-muted-foreground')}
          >
            <CalendarDays />
            {formatDue(data.due, locale)}
          </Badge>
        )}
        <ErrorNote error={error} />
      </div>
      <ConfirmButton
        label={t('tasks.delete')}
        className="md:opacity-0 md:group-hover/step:opacity-100 md:focus-visible:opacity-100"
        onConfirm={() => void run({ type: 'object.delete', id })}
      />
    </li>
  );
}

/** Schritte als Zeitleiste: eine Linie verbindet die Punkte. `current` ist der nächste. */
export function Timeline({ tasks, current }: { tasks: readonly Task[]; current?: string }) {
  return (
    <ol>
      {tasks.map((task) => (
        <Step key={task.id} task={task} current={task.id === current} />
      ))}
    </ol>
  );
}

/** Eine Spalte des Plans, von erledigt zu offen. */
function Track({ title, track, agent }: { title: string; track: PlanTrack; agent: boolean }) {
  const steps = [...track.done, ...track.open];
  if (steps.length === 0) return null;
  return (
    <section className="grid gap-1">
      <h3 className="text-sm font-semibold">{title}</h3>
      <Timeline tasks={steps} {...(agent && track.open[0] && { current: track.open[0].id })} />
    </section>
  );
}

/** Kleine Punkte im Knopf: wie weit der Agent mit seinen Schritten ist. */
function Dots({ track }: { track: PlanTrack }) {
  const steps = [...track.done, ...track.open].slice(-BUTTON_DOTS);
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {steps.map((task) => (
        <span
          key={task.id}
          className={cn(
            'size-1.5 rounded-full',
            task.data.done ? 'bg-primary' : 'ring-1 ring-muted-foreground/50',
          )}
        />
      ))}
    </span>
  );
}

/**
 * Der Plan im Chat: Aufgaben gibt die Person im Gespräch, der Agent legt sie an und hakt
 * sie ab. Der Knopf zeigt den Fortschritt als Punkte, das Panel die ganze Zeitleiste.
 */
export function Plan({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const [open, setOpen] = useState(false);
  const tasks = objectsOfKind(objects, 'task');
  const plan = planOf(tasks);
  const done = tasks.filter((task) => task.data.done).length;
  const steps = plan.agent.done.length + plan.agent.open.length;
  const empty = steps + plan.user.done.length + plan.user.open.length === 0;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="rounded-full text-muted-foreground"
        aria-label={`${t('plan.button')}: ${t('plan.progress', { done, total: tasks.length })}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        {steps > 0 && <Dots track={plan.agent} />}
        {t('plan.button')}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" closeLabel={t('common.close')} className="overflow-y-auto">
          <div className="grid gap-1 pr-8">
            <SheetTitle>{t('plan.title')}</SheetTitle>
            <SheetDescription>{t('plan.description', { name: creatureName })}</SheetDescription>
          </div>
          {empty ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('plan.empty', { name: creatureName })}
            </p>
          ) : (
            <>
              <Track title={t('plan.agent', { name: creatureName })} track={plan.agent} agent />
              <Track title={t('plan.user')} track={plan.user} agent={false} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

import { objectsOfKind } from '@jarvos/sdk';
import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/icon-button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { TaskItem } from '@/widgets/TaskItem';
import { planOf, type Task } from './plan-of';

/**
 * Die Knöpfe neben dem Wesen: auf dem Handy groß, kräftig und auch über durchlaufendem Text
 * lesbar, am PC so zurückhaltend wie die übrigen.
 */
export const headerButton =
  'relative text-foreground max-md:size-11 max-md:bg-background/60 max-md:backdrop-blur-md [&_svg]:size-5 max-md:[&_svg]:size-6 max-md:[&_svg]:stroke-[2.25]';

function Section({ title, tasks }: { title: string; tasks: readonly Task[] }) {
  if (tasks.length === 0) return null;
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      <ul className="grid gap-2">
        {tasks.map((task) => (
          <TaskItem key={task.id} task={task} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Der Plan: Aufgaben gibt die Person im Gespräch, der Agent legt sie an und hakt sie ab.
 * Der Knopf im Chatkopf zählt, was offen ist; die Seite zeigt alles im Vollbild.
 */
export function Plan({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const [open, setOpen] = useState(false);
  const plan = planOf(objectsOfKind(objects, 'task'));
  const count = plan.open.length;

  return (
    <>
      <IconButton
        icon={ListChecks}
        label={t('plan.open', { count })}
        className={headerButton}
        onClick={() => {
          setOpen(true);
        }}
      >
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground tabular-nums"
          >
            {count}
          </span>
        )}
      </IconButton>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={t('plan.title')} closeLabel={t('common.close')}>
          {count + plan.done.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('plan.empty', { name: creatureName })}
            </p>
          ) : (
            <div className="grid gap-6">
              <Section title={t('plan.section.open')} tasks={plan.open} />
              <Section title={t('plan.section.done')} tasks={plan.done} />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

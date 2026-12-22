import { objectsOfKind } from '@jarvos/sdk';
import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { TaskItem } from '@/widgets/TaskItem';
import { planOf, type Task } from './plan';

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
      <Button
        variant="ghost"
        size="sm"
        className="rounded-full text-muted-foreground"
        aria-label={t('plan.open', { count })}
        onClick={() => {
          setOpen(true);
        }}
      >
        <ListChecks className={count > 0 ? 'text-primary' : undefined} />
        {count > 0 && <span className="tabular-nums">{count}</span>}
      </Button>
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

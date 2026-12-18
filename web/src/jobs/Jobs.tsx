import {
  Bot,
  ChevronRight,
  RefreshCw,
  Layers,
  LoaderCircle,
  Sparkles,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';
import { jobsOf, type Job } from './jobs';

const icons: Record<string, LucideIcon> = {
  agent: Bot,
  process: SquareTerminal,
  learning: Sparkles,
  sync: RefreshCw,
};

/**
 * Ein Helfer, Prozess oder Wächter: Kopf mit Zustand, aufgeklappt Auftrag und Ausgabe.
 * `context` steht unter dem Titel, etwa das Gespräch, zu dem er gehört.
 */
export function JobItem({ job, context }: { job: Job; context?: ReactNode }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const { type, watcher, detail, state, output } = job.data;
  const running = state === 'running';
  const Icon = icons[watcher ?? type] ?? Bot;
  const title = watcher ? t(`jobs.watcher.${watcher}`) : job.data.title;
  return (
    <li className="rounded-2xl border bg-card">
      <details className="group/job" open={running}>
        <summary className="flex cursor-pointer list-none items-center gap-3 p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-xl',
              running ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="grid min-w-0 flex-1">
            <span className="truncate text-sm font-medium">{title}</span>
            <span className="truncate text-xs text-muted-foreground">
              {t(`jobs.type.${type}`)} · {formatTime(job.createdAt, locale)}
              {context}
            </span>
          </span>
          <Badge
            variant="secondary"
            className={cn(state === 'failed' && 'text-destructive', running && 'text-primary')}
          >
            {running && <LoaderCircle className="animate-spin" />}
            {t(`jobs.state.${state}`)}
          </Badge>
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open/job:rotate-90"
            aria-hidden="true"
          />
        </summary>
        <div className="grid gap-2 px-3 pb-3">
          {detail && (
            <div className="grid gap-1">
              <span className="text-xs text-muted-foreground">{t(`jobs.detail.${type}`)}</span>
              <code className="max-h-32 overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">
                {detail}
              </code>
            </div>
          )}
          {output && (
            <pre className="max-h-60 overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">
              {output}
            </pre>
          )}
          {running && type === 'process' && (
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => void attempt(() => client.request('jobs.stop', { id: job.id }))}
            >
              {t('jobs.stop')}
            </Button>
          )}
          <ErrorNote error={error} />
        </div>
      </details>
    </li>
  );
}

/**
 * Was neben dem Gespräch läuft: Helfer, die der Agent beauftragt, und Prozesse im
 * Arbeitsplatz. Der Knopf erscheint, sobald es welche gibt, und zählt die laufenden.
 */
export function Jobs({
  conversationId,
  creatureName,
}: {
  conversationId: string;
  creatureName: string;
}) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const [open, setOpen] = useState(false);
  const jobs = jobsOf(objects, conversationId);
  if (jobs.length === 0) return null;
  const running = jobs.filter((job) => job.data.state === 'running').length;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="rounded-full text-muted-foreground"
        aria-label={t('jobs.open', { count: running })}
        onClick={() => {
          setOpen(true);
        }}
      >
        <Layers className={cn(running > 0 && 'text-primary')} />
        {running > 0 && <span className="tabular-nums">{running}</span>}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" closeLabel={t('common.close')} className="overflow-y-auto">
          <div className="grid gap-1 pr-8">
            <SheetTitle>{t('jobs.title')}</SheetTitle>
            <SheetDescription>{t('jobs.hint', { name: creatureName })}</SheetDescription>
          </div>
          <ul className="grid gap-2">
            {jobs.map((job) => (
              <JobItem key={job.id} job={job} />
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}

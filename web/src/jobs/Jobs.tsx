import { Bot, ChevronRight, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/format';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';
import { JOB_ICONS, type Job } from './all-jobs';

/** Das Bild eines Jobs in seinem Kästchen: nach Wächter oder nach Art, hervorgehoben solange er läuft. */
export function JobIcon({ kind, running }: { kind: string; running: boolean }) {
  const Icon = JOB_ICONS[kind] ?? Bot;
  return (
    <span
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-xl',
        running ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground',
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

/**
 * Ein Helfer, Prozess oder Wächter: Kopf mit Zustand, aufgeklappt Auftrag und Ausgabe.
 * `context` steht unter dem Titel, etwa das Gespräch, zu dem er gehört.
 */
export function JobItem({ job, context }: { job: Job; context?: ReactNode }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const { type, watcher, detail, state, output } = job.data;
  const running = state === 'running';
  const title = watcher ? t(`jobs.watcher.${watcher}`) : job.data.title;
  return (
    <li className="rounded-2xl border bg-card">
      <Collapsible defaultOpen={running}>
        <CollapsibleTrigger className="group/job flex w-full cursor-pointer items-center gap-3 rounded-2xl p-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <JobIcon kind={watcher ?? type} running={running} />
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
            className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/job:rotate-90"
            aria-hidden="true"
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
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
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

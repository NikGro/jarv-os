import {
  CONNECTOR_POLL_MINUTES,
  EVENT_COOLDOWN_MINUTES,
  EVENT_DIGEST_TIMES,
  EventDelivery,
  Proactivity,
  WATCHER_INTERVALS,
  type JarvObject,
  type WatcherKind,
} from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { Bot, ChevronRight, LoaderCircle, ShieldCheck } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { JobIcon, JobItem } from '@/jobs/Jobs';
import { allJobs, type Job } from '@/jobs/jobs';
import { cn } from '@/lib/utils';
import { routeHref } from '@/router';
import { useAdvancedMode, useEffectiveSettings, useSettings } from '@/settings';
import { useAction } from '@/useAction';

type Conversation = JarvObject<'conversation'>;

/** Die Wächter von Jarv-OS in ihrer festen Reihenfolge. */
const SYSTEM_WATCHERS: WatcherKind[] = ['learning', 'sync', 'heartbeat', 'event'];

/** Wie oft ein Wächter läuft, als kurzer Satz („Jede Stunde“) oder als Knopf („30 min“). */
function useIntervalText() {
  const { t } = useI18n();
  return {
    every: (minutes: number) =>
      minutes < 60
        ? t('watchers.every.minutes', { minutes })
        : minutes === 60
          ? t('watchers.every.hour')
          : t('watchers.every.hours', { hours: minutes / 60 }),
    short: (minutes: number) =>
      minutes < 60
        ? t('watchers.interval.minutes', { minutes })
        : t('watchers.interval.hours', { hours: minutes / 60 }),
  };
}

/**
 * Ein Wächter von Jarv-OS: Er steht immer da, mit seinem Takt und seinem Zustand. Der
 * letzte Durchgang lässt sich aufklappen. Im erweiterten Modus stellt man bei Herzschlag
 * und Synchronitäts-Wächter ein, wie oft sie laufen, und beim Ereignis-Wächter, wie viel
 * Eigeninitiative der Agent zeigt.
 */
function SystemWatcher({
  kind,
  last,
  creatureName,
}: {
  kind: WatcherKind;
  last: Job | undefined;
  creatureName: string;
}) {
  const { t, locale } = useI18n();
  const settings = useSettings();
  const effective = useEffectiveSettings();
  const advanced = useAdvancedMode();
  const { run, error } = useAction();
  const interval = useIntervalText();
  if (!settings || !effective) return null;

  const minutes =
    kind === 'heartbeat'
      ? effective.heartbeat.intervalMinutes
      : kind === 'sync'
        ? effective.sync.intervalMinutes
        : kind === 'event'
          ? CONNECTOR_POLL_MINUTES
          : null;
  const adjustable = kind === 'heartbeat' || kind === 'sync';
  // Der Herzschlag schaut auch, wenn er niemanden weckt; das merkt er sich selbst.
  const lastAt = kind === 'heartbeat' ? effective.heartbeat.lastRunAt : last?.createdAt;
  const running = last?.data.state === 'running';
  const failed = last?.data.state === 'failed';
  const label = t('watchers.interval');

  const chooseProactivity = (value: string) => {
    const chosen = Proactivity.safeParse(value);
    if (chosen.success)
      void run({ type: 'object.update', id: settings.id, changes: { proactivity: chosen.data } });
  };
  const chooseDelivery = (value: string) => {
    const chosen = EventDelivery.safeParse(value);
    if (chosen.success)
      void run({ type: 'object.update', id: settings.id, changes: { eventDelivery: chosen.data } });
  };
  const choose = (value: string) => {
    const chosen = WATCHER_INTERVALS.find((m) => String(m) === value);
    if (!chosen) return;
    void run({
      type: 'object.update',
      id: settings.id,
      changes:
        kind === 'heartbeat'
          ? { heartbeat: { ...settings.data.heartbeat, intervalMinutes: chosen } }
          : { sync: { intervalMinutes: chosen } },
    });
  };

  return (
    <li className="grid gap-3 rounded-2xl border bg-card p-3">
      <div className="flex items-center gap-3">
        <JobIcon kind={kind} running={running} />
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-sm font-medium">{t(`jobs.watcher.${kind}`)}</span>
          <span className="truncate text-xs text-muted-foreground">
            {minutes === null ? t('watchers.every.reply') : interval.every(minutes)}
          </span>
        </span>
        <Badge
          variant="secondary"
          className={cn(failed && 'text-destructive', running && 'text-primary')}
        >
          {running && <LoaderCircle className="animate-spin" />}
          {running
            ? t('jobs.state.running')
            : failed
              ? t('jobs.state.failed')
              : t('watchers.state.idle')}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {t(`watchers.${kind}.text`, { name: creatureName })}
      </p>
      {advanced && kind === 'event' && (
        <div className="grid gap-2">
          <Segmented
            label={t('watchers.proactivity')}
            value={effective.proactivity}
            options={Proactivity.options.map((value) => ({
              value,
              label: t(`watchers.proactivity.${value}`),
            }))}
            onChange={chooseProactivity}
          />
          <p className="text-xs text-muted-foreground">
            {t(`watchers.proactivity.${effective.proactivity}.text`, { name: creatureName })}
          </p>
          <Segmented
            label={t('watchers.delivery')}
            value={effective.eventDelivery}
            options={EventDelivery.options.map((value) => ({
              value,
              label: t(`watchers.delivery.${value}`),
            }))}
            onChange={chooseDelivery}
          />
          <p className="text-xs text-muted-foreground">
            {t(`watchers.delivery.${effective.eventDelivery}.text`, {
              name: creatureName,
              minutes: EVENT_COOLDOWN_MINUTES,
              morning: EVENT_DIGEST_TIMES[0],
              evening: EVENT_DIGEST_TIMES[1],
            })}
          </p>
        </div>
      )}
      {advanced && adjustable && minutes !== null && (
        <Segmented
          label={label}
          value={String(minutes)}
          options={WATCHER_INTERVALS.map((value) => ({
            value: String(value),
            label: interval.short(value),
          }))}
          onChange={choose}
        />
      )}
      {last?.data.output ? (
        <details className="group/last">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="size-3.5 transition-transform group-open/last:rotate-90"
              aria-hidden="true"
            />
            {t('watchers.last', { time: formatDateTime(lastAt ?? last.createdAt, locale) })}
          </summary>
          <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">
            {last.data.output}
          </pre>
        </details>
      ) : (
        <span className="text-xs text-muted-foreground">
          {lastAt
            ? t('watchers.last', { time: formatDateTime(lastAt, locale) })
            : t('watchers.never')}
        </span>
      )}
      <ErrorNote error={error} />
    </li>
  );
}

/**
 * Die Wächter: oben die von Jarv-OS, die immer da sind, darunter die temporären, also die
 * Helfer und Prozesse, die der Agent gestartet hat. Von ihnen bleibt stehen, was läuft oder
 * nicht fertig geworden ist; Fertiges verschwindet.
 */
export function Watchers({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const jobs = allJobs(objects);
  const conversations = new Map<string, Conversation>(
    objectsOfKind(objects, 'conversation').map((conversation) => [conversation.id, conversation]),
  );
  const name = creatureName;
  const temporary = jobs.filter((job) => job.data.type !== 'watcher' && job.data.state !== 'done');
  // `allJobs` stellt Laufendes und Neues nach oben: Der erste Treffer ist der maßgebliche.
  const latest = (kind: WatcherKind) => jobs.find((job) => job.data.watcher === kind);

  return (
    <div className="grid gap-4">
      <Section
        icon={ShieldCheck}
        title={t('watchers.system.title')}
        description={t('watchers.system.hint')}
      >
        <ul className="grid gap-2">
          {SYSTEM_WATCHERS.map((kind) => (
            <SystemWatcher key={kind} kind={kind} last={latest(kind)} creatureName={name} />
          ))}
        </ul>
      </Section>
      <Section
        icon={Bot}
        title={t('watchers.temporary.title')}
        description={t('watchers.temporary.hint', { name })}
      >
        {temporary.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('watchers.temporary.empty', { name })}</p>
        ) : (
          <ul className="grid gap-2">
            {temporary.map((job) => {
              const conversation = conversations.get(job.data.conversationId);
              return (
                <JobItem
                  key={job.id}
                  job={job}
                  context={
                    conversation && (
                      <>
                        {' · '}
                        <a
                          href={routeHref('chat', conversation.id)}
                          className="underline-offset-2 hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                        >
                          {conversation.data.kind === 'main'
                            ? t('chat.main')
                            : conversation.data.title || t('chat.untitled')}
                        </a>
                      </>
                    )
                  }
                />
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}

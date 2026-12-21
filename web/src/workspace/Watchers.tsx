import {
  CONNECTOR_POLL_MINUTES,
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
import { routeHref } from '@/router';
import { useSettings } from '@/settings';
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

/** Technische Wächter-Einstellungen aus dem erweiterten Menü. */
export function WatcherSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  const interval = useIntervalText();
  if (!settings) return null;
  const { heartbeat, sync, proactivity, discoveryIntervalMinutes } = settings.data;
  const update = (changes: Record<string, unknown>) => {
    void run({ type: 'object.update', id: settings.id, rev: settings.rev, changes });
  };
  return (
    <>
      {(['heartbeat', 'sync'] as const).map((kind) => (
        <Section key={kind} title={t(`jobs.watcher.${kind}`)}>
          <Segmented
            label={t('watchers.interval')}
            value={String(settings.data[kind].intervalMinutes)}
            options={WATCHER_INTERVALS.map((value) => ({
              value: String(value),
              label: interval.short(value),
            }))}
            onChange={(value) => {
              const intervalMinutes = Number(value);
              update(
                kind === 'heartbeat'
                  ? { heartbeat: { ...heartbeat, intervalMinutes } }
                  : { sync: { ...sync, intervalMinutes } },
              );
            }}
          />
        </Section>
      ))}
      <Section title={t('jobs.watcher.event')}>
        <Segmented
          label={t('watchers.discovery.interval')}
          value={String(discoveryIntervalMinutes)}
          options={WATCHER_INTERVALS.map((value) => ({
            value: String(value),
            label: interval.short(value),
          }))}
          onChange={(value) => {
            update({ discoveryIntervalMinutes: Number(value) });
          }}
        />
        <Segmented
          label={t('watchers.proactivity')}
          value={proactivity}
          options={Proactivity.options.map((value) => ({
            value,
            label: t(`watchers.proactivity.${value}`),
          }))}
          onChange={(value) => {
            update({ proactivity: value });
          }}
        />
      </Section>
      <ErrorNote error={error} />
    </>
  );
}

/**
 * Ein Wächter von Jarv-OS: Er steht immer da, mit seinem Takt und seinem Zustand. Der
 * letzte Durchgang lässt sich aufklappen.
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
  const effective = settings?.data;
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
  // Der Herzschlag schaut auch, wenn er niemanden weckt; das merkt er sich selbst.
  const lastAt =
    kind === 'heartbeat'
      ? effective.heartbeat.lastRunAt
      : kind === 'sync'
        ? effective.syncCheckedAt
        : last?.createdAt;
  const checked = kind === 'sync' || kind === 'heartbeat';
  const stamp = lastAt
    ? t(checked ? 'watchers.checked' : 'watchers.last', { time: formatDateTime(lastAt, locale) })
    : t('watchers.never');
  const running = last?.data.state === 'running';
  const failed = last?.data.state === 'failed';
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
          className={failed ? 'text-destructive' : running ? 'text-success' : 'text-warning'}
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
      {checked && <span className="text-xs text-muted-foreground">{stamp}</span>}
      {last?.data.output ? (
        <details className="group/last">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="size-3.5 transition-transform group-open/last:rotate-90"
              aria-hidden="true"
            />
            {t('watchers.last', { time: formatDateTime(last.createdAt, locale) })}
          </summary>
          <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">
            {last.data.output}
          </pre>
        </details>
      ) : (
        !checked && <span className="text-xs text-muted-foreground">{stamp}</span>
      )}
    </li>
  );
}

/**
 * Die Wächter: oben die von Jarv-OS, die immer da sind, darunter die temporären, also die
 * Helfer und Prozesse, die der Agent gestartet hat. Von ihnen bleibt stehen, nur, was gerade läuft.
 */
export function Watchers({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const jobs = allJobs(objects);
  const conversations = new Map<string, Conversation>(
    objectsOfKind(objects, 'conversation').map((conversation) => [conversation.id, conversation]),
  );
  const name = creatureName;
  const temporary = jobs.filter(
    (job) => job.data.type !== 'watcher' && job.data.state === 'running',
  );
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

import { webhookScope } from '@/lib/webhook-scope';
import cronstrue from 'cronstrue';
import 'cronstrue/locales/de.js';
import { CronExpression, type ClientObject, type Repeat } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import {
  ChevronRight,
  CircleAlert,
  Clock,
  Link,
  Play,
  Plus,
  RotateCw,
  SquareTerminal,
} from 'lucide-react';
import { useId, useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Page, PageHeader } from '@/components/page';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAdvancedMode } from '@/settings';
import { useAction } from '@/useAction';
import { useTextDraft } from '@/useTextDraft';

import { WEEK, weekdayName } from './triggerTime.js';
import { CronField, ScheduleForm, WebhookForm, WatcherForm } from './TriggerForms.js';
type Schedule = ClientObject<'schedule'>;
type Webhook = ClientObject<'webhook'>;
type Watcher = ClientObject<'watcher'>;
type TriggerKind = 'schedule' | 'webhook' | 'watcher';
type Trigger = ClientObject<TriggerKind>;

function TriggerScript({ trigger, advanced }: { trigger: Trigger; advanced: boolean }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const current = trigger.data.run;
  const { draft, setDraft, saving, save } = useTextDraft(
    current,
    (content, expected) => {
      if (current !== expected) return Promise.resolve(undefined);
      return run({
        type: 'object.update',
        id: trigger.id,
        rev: trigger.rev,
        changes: { run: content },
      });
    },
    (text) => text.trim(),
  );
  return (
    <details>
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
        {t('triggers.field.run')}
      </summary>
      {advanced ? (
        <div className="mt-2 grid gap-2">
          <Textarea
            aria-label={t('triggers.field.run')}
            value={draft ?? current}
            className="font-mono text-xs"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            className="justify-self-start"
            disabled={draft === null || !draft.trim() || saving}
            onClick={() => void save()}
          >
            {t('common.save')}
          </Button>
          <ErrorNote error={error} />
        </div>
      ) : (
        <code className="mt-1 block max-h-64 overflow-auto rounded-lg bg-muted px-2.5 py-1.5 font-mono text-xs break-all whitespace-pre-wrap">
          {current}
        </code>
      )}
    </details>
  );
}

/** Beschreibt, wann ein Zeitplan läuft, z. B. „Mo, Di, Mi um 07:00“. */
export function describeRepeat(
  repeat: Repeat,
  locale: string,
  t: ReturnType<typeof useI18n>['t'],
): string {
  switch (repeat.type) {
    case 'once':
      return t('triggers.describe.once', { date: formatDateTime(repeat.at, locale) });
    case 'interval':
      return t('triggers.describe.interval', { minutes: repeat.minutes });
    case 'cron':
      try {
        return cronstrue.toString(repeat.expression, {
          locale: locale.startsWith('de') ? 'de' : 'en',
          use24HourTimeFormat: true,
          dayOfWeekStartIndexZero: true,
        });
      } catch {
        return t('triggers.describe.cron');
      }
    case 'daily':
      if (repeat.days.length === 7) return t('triggers.describe.daily', { time: repeat.time });
      return t('triggers.describe.days', {
        days: WEEK.filter((d) => repeat.days.includes(d))
          .map((d) => weekdayName(d, locale))
          .join(', '),
        time: repeat.time,
      });
  }
}

/** Warum ein Auslöser zuletzt nicht lief. */
function Failure({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 font-mono text-xs break-words whitespace-pre-wrap">{text}</span>
    </p>
  );
}

/**
 * Zeile eines Auslösers, zugeklappt: Titel, sein Anlass und eine Zeile Zustand, daneben
 * Schalter und Löschen. Aufgeklappt zeigt sie Einzelheiten zum Anlass und den Ablauf in
 * voller Breite. Bei Skripten stehen Anlass, Zustand und Fehler nur in den Details. Ausgeschaltete treten zurück.
 */
function Row({
  trigger,
  cause,
  icon: Icon,
  status,
  failure,
  children,
}: {
  trigger: Trigger;
  /** Wann der Auslöser anschlägt, in wenigen Worten. */
  cause: React.ReactNode;
  icon: typeof Clock;
  status: React.ReactNode;
  failure?: string | null | undefined;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const { run, attempt, client, error } = useAction();
  const [open, setOpen] = useState(false);
  const advanced = useAdvancedMode();
  const details = useId();
  const { id } = trigger;
  const { title, enabled, runError } = trigger.data;
  const problem = failure ?? (enabled ? runError : null);
  return (
    <li
      className={cn(
        'grid min-w-0 grid-cols-1 [overflow-wrap:anywhere] gap-2 border-t pt-3 first:border-t-0 first:pt-0',
        !enabled && 'opacity-60',
      )}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={details}
          className="group/row -m-1 flex min-w-0 flex-1 items-start gap-2 rounded-lg p-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => {
            setOpen(!open);
          }}
        >
          <ChevronRight
            className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/row:rotate-90"
            aria-hidden="true"
          />
          <span className="grid min-w-0 grid-cols-1 gap-0.5">
            <strong className="font-medium [overflow-wrap:anywhere]">{title}</strong>
            {trigger.kind !== 'watcher' && (
              <>
                {' '}
                <span className="flex items-start gap-1.5 text-sm">
                  <Icon className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{cause}</span>
                </span>
                <span className="pl-5 text-sm text-muted-foreground">{status}</span>
              </>
            )}{' '}
          </span>
        </button>
        <Switch
          checked={enabled}
          aria-label={t('triggers.enabled')}
          onCheckedChange={(checked) => {
            void run({ type: 'object.update', id, changes: { enabled: checked } });
          }}
        />
        <ConfirmButton
          label={t('triggers.delete')}
          onConfirm={() => {
            void run({ type: 'object.delete', id });
          }}
        />
      </div>
      {problem && trigger.kind !== 'watcher' && <Failure text={problem} />}
      {open && (
        <div id={details} className="grid min-w-0 grid-cols-1 gap-2 pl-7">
          {trigger.kind === 'watcher' && (
            <>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
                {status}
              </div>
              {problem && <Failure text={problem} />}
              <div className="grid min-w-0 grid-cols-1 gap-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('triggers.field.command')}
                </span>
                {cause}
              </div>
            </>
          )}
          {children}
          <Button
            variant="secondary"
            className="justify-self-start"
            size="sm"
            disabled={!enabled}
            onClick={() => void attempt(() => client.request('triggers.run', { id }))}
          >
            <Play />
            {t('triggers.runNow')}
          </Button>
          <TriggerScript trigger={trigger} advanced={advanced} />
        </div>
      )}
      <ErrorNote error={error} />
    </li>
  );
}

function CronEditor({ schedule, expression }: { schedule: Schedule; expression: string }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const { draft, setDraft, saving, save } = useTextDraft(
    expression,
    (value, expected) => {
      if (expression !== expected) return Promise.resolve(undefined);
      return run({
        type: 'object.update',
        id: schedule.id,
        rev: schedule.rev,
        changes: { repeat: { type: 'cron', expression: value } },
      });
    },
    (value) => value.trim(),
  );
  return (
    <div className="grid gap-2">
      <CronField value={draft ?? expression} onChange={setDraft} />
      <Button
        variant="secondary"
        size="sm"
        className="justify-self-start"
        disabled={saving || draft === null || !CronExpression.safeParse(draft).success}
        onClick={() => void save()}
      >
        {t('common.save')}
      </Button>
      <ErrorNote error={error} />
    </div>
  );
}

function ScheduleRow({ schedule }: { schedule: Schedule }) {
  const { t, locale } = useI18n();
  const advanced = useAdvancedMode();
  const { repeat, enabled, nextRunAt, lastRunAt } = schedule.data;
  const status = enabled
    ? [
        lastRunAt && t('triggers.ran', { time: formatDateTime(lastRunAt, locale) }),
        nextRunAt && t('triggers.next', { time: formatDateTime(nextRunAt, locale) }),
      ]
        .filter(Boolean)
        .join(' · ')
    : lastRunAt && repeat.type === 'once'
      ? t('triggers.ran', { time: formatDateTime(lastRunAt, locale) })
      : t('triggers.paused');
  return (
    <Row trigger={schedule} cause={describeRepeat(repeat, locale, t)} icon={Clock} status={status}>
      {advanced && repeat.type === 'cron' && (
        <CronEditor schedule={schedule} expression={repeat.expression} />
      )}
    </Row>
  );
}

function WebhookRow({ webhook }: { webhook: Webhook }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const { key, lastCalledAt } = webhook.data;
  const url = `${location.origin}/hooks/${webhook.id}?key=${key}`;
  return (
    <Row
      trigger={webhook}
      cause={t('triggers.webhook.cause')}
      icon={Link}
      status={
        lastCalledAt
          ? t('triggers.webhook.last', { time: formatDateTime(lastCalledAt, locale) })
          : t('triggers.webhook.never')
      }
    >
      <div className="flex min-w-0 items-center gap-1 rounded-lg bg-muted py-0.5 pr-0.5 pl-2.5">
        <code
          className="min-w-0 flex-1 truncate font-mono text-xs"
          title={t('triggers.webhook.url')}
        >{`POST ${url}`}</code>
        <CopyButton text={url} label={t('common.copy')} />
      </div>
      <p className="text-xs text-muted-foreground">
        {t(`triggers.webhook.${webhookScope(location.hostname)}`)}
      </p>
      <ConfirmButton
        icon={RotateCw}
        showLabel
        className="justify-self-start"
        label={t('triggers.webhook.rotate')}
        confirmLabel={t('triggers.webhook.rotateConfirm')}
        onConfirm={() =>
          void attempt(() => client.request('triggers.rotateWebhook', { id: webhook.id }))
        }
      />
      <ErrorNote error={error} />
    </Row>
  );
}

function WatcherRow({ watcher }: { watcher: Watcher }) {
  const { t, locale } = useI18n();
  const { command, enabled, state, lastMatchAt } = watcher.data;
  return (
    <Row
      trigger={watcher}
      cause={
        <code className="block min-w-0 max-w-full font-mono text-xs break-all whitespace-pre-wrap [overflow-wrap:anywhere]">
          {command}
        </code>
      }
      icon={SquareTerminal}
      failure={state === 'failed' ? watcher.data.error : null}
      status={
        <>
          {enabled ? t(`triggers.watcher.state.${state}`) : t('triggers.paused')}
          {', '}
          {lastMatchAt
            ? t('triggers.watcher.last', { time: formatDateTime(lastMatchAt, locale) })
            : t('triggers.watcher.never')}
        </>
      }
    />
  );
}

export function Triggers({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects, status } = useJarvState();
  const advanced = useAdvancedMode();
  const [adding, setAdding] = useState<TriggerKind | null>(null);
  const done = () => {
    setAdding(null);
  };
  const online = status === 'online';
  const sections = [
    { kind: 'schedule', icon: Clock, items: objectsOfKind(objects, 'schedule') },
    { kind: 'watcher', icon: SquareTerminal, items: objectsOfKind(objects, 'watcher') },
    { kind: 'webhook', icon: Link, items: objectsOfKind(objects, 'webhook') },
  ] as const;

  return (
    <Page>
      <PageHeader title={t('triggers.title')} />
      {sections.map(({ kind, icon, items }) => (
        <Section
          key={kind}
          icon={icon}
          title={t(`triggers.${kind}s.title`)}
          description={t(`triggers.${kind}s.hint`, { name: creatureName })}
          action={
            advanced &&
            adding !== kind && (
              <Button
                variant="secondary"
                size="sm"
                disabled={!online}
                onClick={() => {
                  setAdding(kind);
                }}
              >
                <Plus />
                {t(`triggers.${kind}.new`)}
              </Button>
            )
          }
        >
          {adding === kind &&
            (kind === 'schedule' ? (
              <ScheduleForm creatureName={creatureName} onDone={done} />
            ) : kind === 'watcher' ? (
              <WatcherForm creatureName={creatureName} onDone={done} />
            ) : (
              <WebhookForm creatureName={creatureName} onDone={done} />
            ))}
          {items.length === 0 && adding !== kind ? (
            <p className="text-sm text-muted-foreground">
              {t(`triggers.${kind}s.empty`, { name: creatureName })}
            </p>
          ) : (
            <ul className="grid min-w-0 grid-cols-1 gap-3">
              {items.map((trigger) =>
                trigger.kind === 'schedule' ? (
                  <ScheduleRow key={trigger.id} schedule={trigger} />
                ) : trigger.kind === 'watcher' ? (
                  <WatcherRow key={trigger.id} watcher={trigger} />
                ) : (
                  <WebhookRow key={trigger.id} webhook={trigger} />
                ),
              )}
            </ul>
          )}
          {kind === 'webhook' && items.length > 0 && (
            <p className="text-xs text-muted-foreground">{t('triggers.webhook.secret')}</p>
          )}
        </Section>
      ))}
    </Page>
  );
}

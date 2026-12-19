import {
  EVENT_COMMAND,
  PROMPT_COMMAND,
  TRIGGER_RUN_LIMIT,
  WATCHER_COMMAND_LIMIT,
  type JarvObject,
  type Repeat,
} from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { ChevronRight, CircleAlert, Clock, Link, Plus, SquareTerminal } from 'lucide-react';
import { useId, useState, type SubmitEvent } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Page, PageHeader } from '@/components/page';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAdvancedMode } from '@/settings';
import { useAction } from '@/useAction';

type Schedule = JarvObject<'schedule'>;
type Webhook = JarvObject<'webhook'>;
type Watcher = JarvObject<'watcher'>;
type TriggerKind = 'schedule' | 'webhook' | 'watcher';
type Trigger = JarvObject<TriggerKind>;
type RepeatType = Repeat['type'];

/** Wochentage in der Reihenfolge Montag bis Sonntag (0 = Sonntag). */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function weekdayName(day: number, locale: string): string {
  // Der 4. Januar 2026 ist ein Sonntag.
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 0, 4 + day)),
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

/** Ein Zeitpunkt für `<input type="datetime-local">`, eine Stunde ab jetzt. */
function inAnHour(): string {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:00`;
}

/** Was die Formulare aller Auslöser teilen: Name und Ablauf. */
function useTriggerFields(kind: TriggerKind) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [run, setRun] = useState(() => `${PROMPT_COMMAND} "${t(`triggers.run.example.${kind}`)}"`);
  return {
    title,
    run,
    setTitle,
    setRun,
    complete: Boolean(title.trim() && run.trim()),
    data: { title: title.trim(), run: run.trim() },
  };
}

function TitleField({ fields }: { fields: ReturnType<typeof useTriggerFields> }) {
  const { t } = useI18n();
  return (
    <Field label={t('triggers.field.title')}>
      <Input
        value={fields.title}
        maxLength={200}
        required
        onChange={(e) => {
          fields.setTitle(e.target.value);
        }}
      />
    </Field>
  );
}

/** Der Ablauf: ein freies Skript, gleich für jede Art von Auslöser. */
function RunField({
  fields,
  creatureName,
}: {
  fields: ReturnType<typeof useTriggerFields>;
  creatureName: string;
}) {
  const { t } = useI18n();
  return (
    <Field
      label={t('triggers.field.run')}
      hint={t('triggers.field.run.hint', {
        name: creatureName,
        command: PROMPT_COMMAND,
        event: EVENT_COMMAND,
      })}
    >
      <Textarea
        value={fields.run}
        rows={4}
        className="font-mono text-xs"
        maxLength={TRIGGER_RUN_LIMIT}
        required
        spellCheck={false}
        autoCapitalize="off"
        onChange={(e) => {
          fields.setRun(e.target.value);
        }}
      />
    </Field>
  );
}

function FormButtons({ complete, onDone }: { complete: boolean; onDone: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={!complete}>
        {t('triggers.create')}
      </Button>
      <Button type="button" variant="ghost" onClick={onDone}>
        {t('triggers.cancel')}
      </Button>
    </div>
  );
}

function ScheduleForm({ creatureName, onDone }: { creatureName: string; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const fields = useTriggerFields('schedule');
  const [type, setType] = useState<RepeatType>('daily');
  const [at, setAt] = useState(inAnHour);
  const [time, setTime] = useState('07:00');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [minutes, setMinutes] = useState(60);

  const repeat = (): Repeat => {
    if (type === 'once') return { type, at: new Date(at).toISOString() };
    if (type === 'interval') return { type, minutes };
    return { type, time, days };
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run({
      type: 'object.create',
      kind: 'schedule',
      data: { ...fields.data, repeat: repeat() },
    }).then((id) => {
      if (id) onDone();
    });
  };

  return (
    <form className="grid gap-3 rounded-xl bg-secondary p-4" onSubmit={submit}>
      <TitleField fields={fields} />
      <Field as="div" label={t('triggers.field.repeat')}>
        <Segmented
          label={t('triggers.field.repeat')}
          value={type}
          options={(['once', 'daily', 'interval'] as const).map((value) => ({
            value,
            label: t(`triggers.repeat.${value}`),
          }))}
          onChange={setType}
        />
      </Field>
      {type === 'once' && (
        <Field label={t('triggers.field.at')}>
          <Input
            type="datetime-local"
            className="w-auto"
            value={at}
            required
            onChange={(e) => {
              setAt(e.target.value);
            }}
          />
        </Field>
      )}
      {type === 'daily' && (
        <div className="flex flex-wrap gap-3">
          <Field label={t('triggers.field.time')}>
            <Input
              type="time"
              className="w-auto"
              value={time}
              required
              onChange={(e) => {
                setTime(e.target.value);
              }}
            />
          </Field>
          <Field as="div" label={t('triggers.field.days')}>
            <ToggleGroup
              type="multiple"
              className="flex-wrap rounded-2xl"
              aria-label={t('triggers.field.days')}
              value={days.map(String)}
              onValueChange={(next) => {
                // Mindestens ein Tag bleibt gewählt.
                if (next.length > 0) setDays(next.map(Number).sort());
              }}
            >
              {WEEK.map((day) => (
                <ToggleGroupItem key={day} value={String(day)} className="min-w-11 px-2.5">
                  {weekdayName(day, locale)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        </div>
      )}
      {type === 'interval' && (
        <Field label={t('triggers.field.minutes')}>
          <Input
            type="number"
            className="w-32"
            min={5}
            max={10080}
            step={5}
            value={minutes}
            required
            onChange={(e) => {
              setMinutes(Number(e.target.value));
            }}
          />
        </Field>
      )}
      <RunField fields={fields} creatureName={creatureName} />
      <FormButtons complete={fields.complete} onDone={onDone} />
      <ErrorNote error={error} />
    </form>
  );
}

function WebhookForm({ creatureName, onDone }: { creatureName: string; onDone: () => void }) {
  const { run, error } = useAction();
  const fields = useTriggerFields('webhook');
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run({ type: 'object.create', kind: 'webhook', data: fields.data }).then((id) => {
      if (id) onDone();
    });
  };
  return (
    <form className="grid gap-3 rounded-xl bg-secondary p-4" onSubmit={submit}>
      <TitleField fields={fields} />
      <RunField fields={fields} creatureName={creatureName} />
      <FormButtons complete={fields.complete} onDone={onDone} />
      <ErrorNote error={error} />
    </form>
  );
}

function WatcherForm({ creatureName, onDone }: { creatureName: string; onDone: () => void }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const fields = useTriggerFields('watcher');
  const [command, setCommand] = useState('');
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run({
      type: 'object.create',
      kind: 'watcher',
      data: { ...fields.data, command: command.trim() },
    }).then((id) => {
      if (id) onDone();
    });
  };
  return (
    <form className="grid gap-3 rounded-xl bg-secondary p-4" onSubmit={submit}>
      <TitleField fields={fields} />
      <Field label={t('triggers.field.command')} hint={t('triggers.field.command.hint')}>
        <Input
          value={command}
          className="font-mono"
          placeholder={t('triggers.field.command.placeholder')}
          maxLength={WATCHER_COMMAND_LIMIT}
          required
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => {
            setCommand(e.target.value);
          }}
        />
      </Field>
      <RunField fields={fields} creatureName={creatureName} />
      <FormButtons complete={fields.complete && Boolean(command.trim())} onDone={onDone} />
      <ErrorNote error={error} />
    </form>
  );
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
  const { run, error } = useAction();
  const [open, setOpen] = useState(false);
  const details = useId();
  const { id } = trigger;
  const { title, enabled, runError } = trigger.data;
  const problem = enabled ? (failure ?? runError) : null;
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
          <div className="grid gap-1">
            <span className="text-xs font-medium text-muted-foreground">
              {t('triggers.field.run')}
            </span>
            <code className="max-h-64 overflow-auto rounded-lg bg-muted px-2.5 py-1.5 font-mono text-xs break-all whitespace-pre-wrap">
              {trigger.data.run}
            </code>
          </div>
        </div>
      )}
      <ErrorNote error={error} />
    </li>
  );
}

function ScheduleRow({ schedule }: { schedule: Schedule }) {
  const { t, locale } = useI18n();
  const { repeat, enabled, nextRunAt, lastRunAt } = schedule.data;
  const status = enabled
    ? nextRunAt && t('triggers.next', { time: formatDateTime(nextRunAt, locale) })
    : lastRunAt && repeat.type === 'once'
      ? t('triggers.ran', { time: formatDateTime(lastRunAt, locale) })
      : t('triggers.paused');
  return (
    <Row
      trigger={schedule}
      cause={describeRepeat(repeat, locale, t)}
      icon={Clock}
      status={status}
    />
  );
}

function WebhookRow({ webhook }: { webhook: Webhook }) {
  const { t, locale } = useI18n();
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
      <p className="-mt-2 text-muted-foreground">{t('triggers.hint', { name: creatureName })}</p>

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

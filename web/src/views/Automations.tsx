import type { JarvObject, Repeat } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { Activity, Clock, Link, Plus } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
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
import { routeHref } from '@/router';
import { useAction } from '@/useAction';

type Schedule = JarvObject<'schedule'>;
type Webhook = JarvObject<'webhook'>;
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
      return t('automations.describe.once', { date: formatDateTime(repeat.at, locale) });
    case 'interval':
      return t('automations.describe.interval', { minutes: repeat.minutes });
    case 'daily':
      if (repeat.days.length === 7) return t('automations.describe.daily', { time: repeat.time });
      return t('automations.describe.days', {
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

function TextFields({
  title,
  instruction,
  placeholder,
  onTitle,
  onInstruction,
}: {
  title: string;
  instruction: string;
  placeholder: string;
  onTitle: (value: string) => void;
  onInstruction: (value: string) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <Field label={t('automations.field.title')}>
        <Input
          value={title}
          maxLength={200}
          required
          onChange={(e) => {
            onTitle(e.target.value);
          }}
        />
      </Field>
      <Field label={t('automations.field.instruction')}>
        <Textarea
          value={instruction}
          placeholder={placeholder}
          rows={3}
          maxLength={4000}
          required
          onChange={(e) => {
            onInstruction(e.target.value);
          }}
        />
      </Field>
    </>
  );
}

function ScheduleForm({ creatureName, onDone }: { creatureName: string; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const [title, setTitle] = useState('');
  const [instruction, setInstruction] = useState('');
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
      data: { title: title.trim(), instruction: instruction.trim(), repeat: repeat() },
    }).then((id) => {
      if (id) onDone();
    });
  };

  return (
    <form className="grid gap-3 rounded-xl bg-secondary p-4" onSubmit={submit}>
      <TextFields
        title={title}
        instruction={instruction}
        placeholder={t('automations.field.instruction.schedule', { name: creatureName })}
        onTitle={setTitle}
        onInstruction={setInstruction}
      />
      <Field as="div" label={t('automations.field.repeat')}>
        <Segmented
          label={t('automations.field.repeat')}
          value={type}
          options={(['once', 'daily', 'interval'] as const).map((value) => ({
            value,
            label: t(`automations.repeat.${value}`),
          }))}
          onChange={setType}
        />
      </Field>
      {type === 'once' && (
        <Field label={t('automations.field.at')}>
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
          <Field label={t('automations.field.time')}>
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
          <Field as="div" label={t('automations.field.days')}>
            <ToggleGroup
              type="multiple"
              className="flex-wrap rounded-2xl"
              aria-label={t('automations.field.days')}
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
        <Field label={t('automations.field.minutes')}>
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
      <div className="flex gap-2">
        <Button type="submit" disabled={!title.trim() || !instruction.trim()}>
          {t('automations.create')}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('automations.cancel')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

function WebhookForm({ creatureName, onDone }: { creatureName: string; onDone: () => void }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [title, setTitle] = useState('');
  const [instruction, setInstruction] = useState('');
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run({
      type: 'object.create',
      kind: 'webhook',
      data: { title: title.trim(), instruction: instruction.trim() },
    }).then((id) => {
      if (id) onDone();
    });
  };
  return (
    <form className="grid gap-3 rounded-xl bg-secondary p-4" onSubmit={submit}>
      <TextFields
        title={title}
        instruction={instruction}
        placeholder={t('automations.field.instruction.webhook', { name: creatureName })}
        onTitle={setTitle}
        onInstruction={setInstruction}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={!title.trim() || !instruction.trim()}>
          {t('automations.create')}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('automations.cancel')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** Zeile eines Zeitplans oder Webhooks; ausgeschaltete treten zurück. */
function Row({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        'grid grid-cols-[1fr_auto] items-start gap-3 border-t pt-3 first:border-t-0 first:pt-0',
        !enabled && 'opacity-60',
      )}
    >
      {children}
    </li>
  );
}

function ScheduleRow({ schedule }: { schedule: Schedule }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const { title, instruction, repeat, enabled, nextRunAt, lastRunAt } = schedule.data;
  const status = enabled
    ? nextRunAt && t('automations.next', { time: formatDateTime(nextRunAt, locale) })
    : lastRunAt && repeat.type === 'once'
      ? t('automations.ran', { time: formatDateTime(lastRunAt, locale) })
      : t('automations.paused');
  return (
    <Row enabled={enabled}>
      <div className="grid min-w-0 gap-1">
        <strong className="font-medium">{title}</strong>
        <span className="flex items-start gap-1.5 text-sm">
          <Clock className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {describeRepeat(repeat, locale, t)}
            {status && <span className="text-muted-foreground">, {status}</span>}
          </span>
        </span>
        <p className="line-clamp-2 text-sm text-muted-foreground">{instruction}</p>
        <ErrorNote error={error} />
      </div>
      <div className="flex items-center gap-1">
        <Switch
          checked={enabled}
          aria-label={t('automations.enabled')}
          onCheckedChange={(checked) => {
            void run({ type: 'object.update', id: schedule.id, changes: { enabled: checked } });
          }}
        />
        <ConfirmButton
          label={t('automations.delete')}
          onConfirm={() => {
            void run({ type: 'object.delete', id: schedule.id });
          }}
        />
      </div>
    </Row>
  );
}

function WebhookRow({ webhook }: { webhook: Webhook }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const { title, instruction, key, enabled, lastCalledAt } = webhook.data;
  const url = `${location.origin}/hooks/${webhook.id}?key=${key}`;
  return (
    <Row enabled={enabled}>
      <div className="grid min-w-0 gap-1">
        <strong className="font-medium">{title}</strong>
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Link className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {lastCalledAt
              ? t('automations.webhook.last', { time: formatDateTime(lastCalledAt, locale) })
              : t('automations.webhook.never')}
          </span>
        </span>
        <p className="line-clamp-2 text-sm text-muted-foreground">{instruction}</p>
        <div className="flex min-w-0 items-center gap-1 rounded-lg bg-muted py-0.5 pr-0.5 pl-2.5">
          <code
            className="min-w-0 flex-1 truncate font-mono text-xs"
            title={t('automations.webhook.url')}
          >{`POST ${url}`}</code>
          <CopyButton text={url} label={t('common.copy')} />
        </div>
        <ErrorNote error={error} />
      </div>
      <div className="flex items-center gap-1">
        <Switch
          checked={enabled}
          aria-label={t('automations.enabled')}
          onCheckedChange={(checked) => {
            void run({ type: 'object.update', id: webhook.id, changes: { enabled: checked } });
          }}
        />
        <ConfirmButton
          label={t('automations.delete')}
          onConfirm={() => {
            void run({ type: 'object.delete', id: webhook.id });
          }}
        />
      </div>
    </Row>
  );
}

function Heartbeat({ creatureName }: { creatureName: string }) {
  const { t, locale } = useI18n();
  const { objects } = useJarvState();
  const settings = objectsOfKind(objects, 'settings')[0]?.data;
  const last = settings?.heartbeat.lastRunAt;
  const quiet = settings?.quietHours;
  return (
    <Section
      icon={Activity}
      title={t('automations.heartbeat.title')}
      description={t('automations.heartbeat.text', { name: creatureName })}
      action={
        <span className="text-xs text-muted-foreground">
          {last
            ? t('automations.heartbeat.last', { time: formatDateTime(last, locale) })
            : t('automations.heartbeat.never')}
        </span>
      }
    >
      <p className="text-sm">
        {quiet
          ? t('automations.quiet', { start: quiet.start, end: quiet.end, name: creatureName })
          : t('automations.quiet.none')}{' '}
        <a
          href={routeHref('settings', 'time')}
          className="text-primary underline underline-offset-2"
        >
          {t('automations.quiet.edit')}
        </a>
      </p>
    </Section>
  );
}

export function Automations({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects, status } = useJarvState();
  const [adding, setAdding] = useState<'schedule' | 'webhook' | null>(null);
  const schedules = objectsOfKind(objects, 'schedule');
  const webhooks = objectsOfKind(objects, 'webhook');
  const online = status === 'online';

  const addButton = (kind: 'schedule' | 'webhook') =>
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
        {t(kind === 'schedule' ? 'automations.schedule.new' : 'automations.webhook.new')}
      </Button>
    );

  return (
    <Page>
      <PageHeader title={t('automations.title')} />
      <p className="-mt-2 text-muted-foreground">{t('automations.hint', { name: creatureName })}</p>

      <Section icon={Clock} title={t('automations.schedules.title')} action={addButton('schedule')}>
        {adding === 'schedule' && (
          <ScheduleForm
            creatureName={creatureName}
            onDone={() => {
              setAdding(null);
            }}
          />
        )}
        {schedules.length === 0 && adding !== 'schedule' ? (
          <p className="text-sm text-muted-foreground">
            {t('automations.schedules.empty', { name: creatureName })}
          </p>
        ) : (
          <ul className="grid gap-3">
            {schedules.map((schedule) => (
              <ScheduleRow key={schedule.id} schedule={schedule} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        icon={Link}
        title={t('automations.webhooks.title')}
        description={t('automations.webhooks.hint', { name: creatureName })}
        action={addButton('webhook')}
      >
        {adding === 'webhook' && (
          <WebhookForm
            creatureName={creatureName}
            onDone={() => {
              setAdding(null);
            }}
          />
        )}
        {webhooks.length === 0 && adding !== 'webhook' ? (
          <p className="text-sm text-muted-foreground">{t('automations.webhooks.empty')}</p>
        ) : (
          <>
            <ul className="grid gap-3">
              {webhooks.map((webhook) => (
                <WebhookRow key={webhook.id} webhook={webhook} />
              ))}
            </ul>
            {webhooks.length > 0 && (
              <p className="text-xs text-muted-foreground">{t('automations.webhook.secret')}</p>
            )}
          </>
        )}
      </Section>

      <Heartbeat creatureName={creatureName} />
    </Page>
  );
}

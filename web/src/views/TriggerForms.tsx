import {
  CronExpression,
  EVENT_COMMAND,
  PROMPT_COMMAND,
  TRIGGER_RUN_LIMIT,
  WATCHER_COMMAND_LIMIT,
  type Repeat,
} from '@jarvos/schema';
import { useState, type SubmitEvent } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Segmented } from '@/components/segmented';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useI18n } from '@/i18n';
import { useAction } from '@/useAction';

import { useAdvancedMode, useSettings } from '@/settings';
import { WEEK, weekdayName } from './triggerTime.js';
type TriggerKind = 'schedule' | 'webhook' | 'watcher';
type RepeatType = Repeat['type'];
/** Ein Zeitpunkt für `<input type="datetime-local">`, eine Stunde ab jetzt. */
function inAnHour(): string {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(0, 0, 0);
  return localMinute(date);
}
function localMinute(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

export function ScheduleForm({
  creatureName,
  onDone,
}: {
  creatureName: string;
  onDone: () => void;
}) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const zone = useSettings()?.data.timezone || t('triggers.systemZone');
  const advanced = useAdvancedMode();
  const fields = useTriggerFields('schedule');
  const [type, setType] = useState<RepeatType>('daily');
  const [at, setAt] = useState(inAnHour);
  const [time, setTime] = useState('07:00');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [minutes, setMinutes] = useState(60);
  const [expression, setExpression] = useState('0 7 * * 1-5');
  const repeatTypes: RepeatType[] = ['once', 'daily', 'interval'];
  if (advanced) repeatTypes.push('cron');

  const repeat = (): Repeat => {
    if (type === 'once') return { type, at: new Date(at).toISOString() };
    if (type === 'interval') return { type, minutes };
    if (type === 'cron') return { type, expression };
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
          options={repeatTypes.map((value) => ({
            value,
            label: t(`triggers.repeat.${value}`),
          }))}
          onChange={setType}
        />
      </Field>
      {type === 'once' && (
        <Field
          label={t('triggers.field.at') + ' · ' + Intl.DateTimeFormat().resolvedOptions().timeZone}
        >
          <Input
            type="datetime-local"
            min={localMinute(new Date())}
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
          <Field label={t('triggers.field.time') + ' · ' + zone}>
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
      {type === 'cron' && <CronField value={expression} onChange={setExpression} />}
      <RunField fields={fields} creatureName={creatureName} />
      <FormButtons
        complete={
          fields.complete && (type !== 'cron' || CronExpression.safeParse(expression).success)
        }
        onDone={onDone}
      />
      <ErrorNote error={error} />
    </form>
  );
}

export function CronField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  return (
    <Field label={t('triggers.cron.expression')} hint={t('triggers.cron.fields')}>
      <Input
        className="font-mono"
        value={value}
        maxLength={120}
        required
        spellCheck={false}
        autoCapitalize="off"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

export function WebhookForm({
  creatureName,
  onDone,
}: {
  creatureName: string;
  onDone: () => void;
}) {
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

export function WatcherForm({
  creatureName,
  onDone,
}: {
  creatureName: string;
  onDone: () => void;
}) {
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

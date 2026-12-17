import type { JarvObject, Repeat } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { useState, type SubmitEvent } from 'react';
import { Card, ConfirmButton, CopyButton, ErrorNote, Segmented, Switch } from '../components.js';
import { formatDateTime } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useJarvState } from '../jarv.js';
import { useAction } from '../useAction.js';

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
      <label className="field">
        <span>{t('automations.field.title')}</span>
        <input
          value={title}
          maxLength={200}
          required
          onChange={(e) => {
            onTitle(e.target.value);
          }}
        />
      </label>
      <label className="field">
        <span>{t('automations.field.instruction')}</span>
        <textarea
          value={instruction}
          placeholder={placeholder}
          rows={3}
          maxLength={4000}
          required
          onChange={(e) => {
            onInstruction(e.target.value);
          }}
        />
      </label>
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
    <form className="automation-form" onSubmit={submit}>
      <TextFields
        title={title}
        instruction={instruction}
        placeholder={t('automations.field.instruction.schedule', { name: creatureName })}
        onTitle={setTitle}
        onInstruction={setInstruction}
      />
      <div className="field">
        <span>{t('automations.field.repeat')}</span>
        <Segmented
          label={t('automations.field.repeat')}
          value={type}
          options={(['once', 'daily', 'interval'] as const).map((value) => ({
            value,
            label: t(`automations.repeat.${value}`),
          }))}
          onChange={setType}
        />
      </div>
      {type === 'once' && (
        <label className="field">
          <span>{t('automations.field.at')}</span>
          <input
            type="datetime-local"
            value={at}
            required
            onChange={(e) => {
              setAt(e.target.value);
            }}
          />
        </label>
      )}
      {type === 'daily' && (
        <div className="field-row">
          <label className="field">
            <span>{t('automations.field.time')}</span>
            <input
              type="time"
              value={time}
              required
              onChange={(e) => {
                setTime(e.target.value);
              }}
            />
          </label>
          <div className="field">
            <span>{t('automations.field.days')}</span>
            <div className="day-picker" role="group" aria-label={t('automations.field.days')}>
              {WEEK.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={days.includes(day)}
                  onClick={() => {
                    setDays((current) =>
                      current.includes(day)
                        ? current.length > 1
                          ? current.filter((d) => d !== day)
                          : current
                        : [...current, day].sort(),
                    );
                  }}
                >
                  {weekdayName(day, locale)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {type === 'interval' && (
        <label className="field">
          <span>{t('automations.field.minutes')}</span>
          <input
            type="number"
            min={5}
            max={10080}
            step={5}
            value={minutes}
            required
            onChange={(e) => {
              setMinutes(Number(e.target.value));
            }}
          />
        </label>
      )}
      <div className="actions">
        <button
          type="submit"
          className="button primary"
          disabled={!title.trim() || !instruction.trim()}
        >
          {t('automations.create')}
        </button>
        <button type="button" className="button secondary" onClick={onDone}>
          {t('automations.cancel')}
        </button>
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
    <form className="automation-form" onSubmit={submit}>
      <TextFields
        title={title}
        instruction={instruction}
        placeholder={t('automations.field.instruction.webhook', { name: creatureName })}
        onTitle={setTitle}
        onInstruction={setInstruction}
      />
      <div className="actions">
        <button
          type="submit"
          className="button primary"
          disabled={!title.trim() || !instruction.trim()}
        >
          {t('automations.create')}
        </button>
        <button type="button" className="button secondary" onClick={onDone}>
          {t('automations.cancel')}
        </button>
      </div>
      <ErrorNote error={error} />
    </form>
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
    <li className={`automation${enabled ? '' : ' off'}`}>
      <div className="automation-main">
        <strong>{title}</strong>
        <span className="automation-when">
          <Icon name="clock" size={14} />
          <span>
            {describeRepeat(repeat, locale, t)}
            {status && <span className="muted"> · {status}</span>}
          </span>
        </span>
        <p className="muted small automation-instruction">{instruction}</p>
        <ErrorNote error={error} />
      </div>
      <div className="automation-actions">
        <Switch
          checked={enabled}
          label={t('automations.enabled')}
          onChange={(checked) => {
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
    </li>
  );
}

function WebhookRow({ webhook }: { webhook: Webhook }) {
  const { t, locale } = useI18n();
  const { run, error } = useAction();
  const { title, instruction, key, enabled, lastCalledAt } = webhook.data;
  const url = `${location.origin}/hooks/${webhook.id}?key=${key}`;
  return (
    <li className={`automation${enabled ? '' : ' off'}`}>
      <div className="automation-main">
        <strong>{title}</strong>
        <span className="automation-when muted">
          <Icon name="link" size={14} />
          <span>
            {lastCalledAt
              ? t('automations.webhook.last', { time: formatDateTime(lastCalledAt, locale) })
              : t('automations.webhook.never')}
          </span>
        </span>
        <p className="muted small automation-instruction">{instruction}</p>
        <div className="webhook-url">
          <code title={t('automations.webhook.url')}>{`POST ${url}`}</code>
          <CopyButton text={url} label={t('common.copy')} />
        </div>
        <ErrorNote error={error} />
      </div>
      <div className="automation-actions">
        <Switch
          checked={enabled}
          label={t('automations.enabled')}
          onChange={(checked) => {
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
    </li>
  );
}

function Heartbeat({ creatureName }: { creatureName: string }) {
  const { t, locale } = useI18n();
  const { objects } = useJarvState();
  const settings = objectsOfKind(objects, 'settings')[0]?.data;
  const last = settings?.heartbeat.lastRunAt;
  const quiet = settings?.quietHours;
  return (
    <Card className="heartbeat-card">
      <div className="card-header">
        <Icon name="pulse" />
        <h2>{t('automations.heartbeat.title')}</h2>
        <span className="muted small">
          {last
            ? t('automations.heartbeat.last', { time: formatDateTime(last, locale) })
            : t('automations.heartbeat.never')}
        </span>
      </div>
      <p className="muted">{t('automations.heartbeat.text', { name: creatureName })}</p>
      <p className="small">
        {quiet
          ? t('automations.quiet', { start: quiet.start, end: quiet.end })
          : t('automations.quiet.none')}{' '}
        <a href="#settings">{t('automations.quiet.edit')}</a>
      </p>
    </Card>
  );
}

export function Automations({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const { objects, status } = useJarvState();
  const [adding, setAdding] = useState<'schedule' | 'webhook' | null>(null);
  const schedules = objectsOfKind(objects, 'schedule');
  const webhooks = objectsOfKind(objects, 'webhook');
  const online = status === 'online';

  return (
    <div className="page">
      <header className="view-header">
        <h1>{t('automations.title')}</h1>
      </header>
      <p className="muted page-intro">{t('automations.hint', { name: creatureName })}</p>
      <div className="stack">
        <Card>
          <div className="card-header">
            <Icon name="clock" />
            <h2>{t('automations.schedules.title')}</h2>
            {adding !== 'schedule' && (
              <button
                type="button"
                className="button secondary"
                disabled={!online}
                onClick={() => {
                  setAdding('schedule');
                }}
              >
                <Icon name="plus" size={16} />
                {t('automations.schedule.new')}
              </button>
            )}
          </div>
          {adding === 'schedule' && (
            <ScheduleForm
              creatureName={creatureName}
              onDone={() => {
                setAdding(null);
              }}
            />
          )}
          {schedules.length === 0 && adding !== 'schedule' ? (
            <p className="muted">{t('automations.schedules.empty', { name: creatureName })}</p>
          ) : (
            <ul className="automations">
              {schedules.map((schedule) => (
                <ScheduleRow key={schedule.id} schedule={schedule} />
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="card-header">
            <Icon name="link" />
            <h2>{t('automations.webhooks.title')}</h2>
            {adding !== 'webhook' && (
              <button
                type="button"
                className="button secondary"
                disabled={!online}
                onClick={() => {
                  setAdding('webhook');
                }}
              >
                <Icon name="plus" size={16} />
                {t('automations.webhook.new')}
              </button>
            )}
          </div>
          <p className="muted">{t('automations.webhooks.hint', { name: creatureName })}</p>
          {adding === 'webhook' && (
            <WebhookForm
              creatureName={creatureName}
              onDone={() => {
                setAdding(null);
              }}
            />
          )}
          {webhooks.length === 0 && adding !== 'webhook' ? (
            <p className="muted">{t('automations.webhooks.empty')}</p>
          ) : (
            <>
              <ul className="automations">
                {webhooks.map((webhook) => (
                  <WebhookRow key={webhook.id} webhook={webhook} />
                ))}
              </ul>
              {webhooks.length > 0 && (
                <p className="muted small">{t('automations.webhook.secret')}</p>
              )}
            </>
          )}
        </Card>

        <Heartbeat creatureName={creatureName} />
      </div>
    </div>
  );
}

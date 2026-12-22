import type { UsageWindow } from '@jarvos/schema';
import { Meter } from '@/components/meter';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';

/** Ab diesem Anteil wird ein Kontingent als knapp hervorgehoben. */
const USAGE_WARNING_PERCENT = 80;

/**
 * Wie viel von den Kontingenten des Abos verbraucht ist und wann sie wieder frei werden.
 * Nennt Claude keine Zahlen, bleibt der Bereich weg.
 */
export function UsageWindows() {
  const { t, locale } = useI18n();
  const windows = useRemote('account.usage', {}, 'account').data;
  if (!windows?.length) return null;
  const label = (window: UsageWindow) =>
    window.kind === 'model'
      ? t('account.usage.model', { model: window.label ?? '' })
      : t(`account.usage.${window.kind}`);
  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-medium">{t('account.usage.title')}</h3>
      {windows.map((window) => (
        <Meter
          key={`${window.kind}-${window.label ?? ''}`}
          label={label(window)}
          value={window.utilization}
          hint={
            window.resetsAt &&
            t('account.usage.resets', { time: formatDateTime(window.resetsAt, locale) })
          }
          className={
            window.utilization >= 100
              ? 'bg-destructive'
              : window.utilization >= USAGE_WARNING_PERCENT
                ? 'bg-warning'
                : undefined
          }
        />
      ))}
    </div>
  );
}

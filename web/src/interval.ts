import type { useI18n } from '@/i18n';

const HOUR = 60;
const DAY = 24 * HOUR;

/** Ein Takt als kurzer Satz, überall gleich: „Jede Stunde“, „Alle 2 Tage“, „Alle 90 Minuten“. */
export function describeInterval(minutes: number, t: ReturnType<typeof useI18n>['t']): string {
  if (minutes % DAY === 0)
    return minutes === DAY ? t('interval.day') : t('interval.days', { days: minutes / DAY });
  if (minutes % HOUR === 0)
    return minutes === HOUR ? t('interval.hour') : t('interval.hours', { hours: minutes / HOUR });
  return minutes === 1 ? t('interval.minute') : t('interval.minutes', { minutes });
}

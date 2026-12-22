import { Hourglass } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAccount } from '@/account/useAccount';
import { formatDateTime, formatTime, isoDate } from '@/format';
import { useI18n } from '@/i18n';

/** Wann es weitergeht: heute nur mit Uhrzeit, sonst mit Datum. */
function resumeText(until: string, locale: string, t: ReturnType<typeof useI18n>['t']): string {
  return isoDate(new Date(until)) === isoDate(new Date())
    ? t('chat.limit.today', { time: formatTime(until, locale) })
    : t('chat.limit.later', { time: formatDateTime(until, locale) });
}

/**
 * Ist das Kontingent des Claude-Abos aufgebraucht, sagt das ein Banner über dem Eingabefeld,
 * mit der Zeit, zu der es weitergeht. Ist die Zeit erreicht, verschwindet es von selbst.
 */
export function LimitBanner() {
  const { t, locale } = useI18n();
  const limit = useAccount()?.limit;
  const until = limit?.until ?? null;
  const [passed, setPassed] = useState<string | null>(null);

  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(
      () => {
        setPassed(until);
      },
      Math.max(0, Date.parse(until) - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [until]);

  if (!limit || (until && passed === until)) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm"
    >
      <Hourglass className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <p>
        {t('chat.limit.title')} {until ? resumeText(until, locale, t) : t('chat.limit.unknown')}
      </p>
    </div>
  );
}

/** Datum als `YYYY-MM-DD` in lokaler Zeit, wie es Aufgaben speichern. */
export function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Tage zwischen heute und einem `YYYY-MM-DD`-Datum (negativ = vergangen). */
export function daysFromToday(date: string, today: Date = new Date()): number {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  const target = Date.UTC(y, m - 1, d);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target - now) / 86_400_000);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Ein `Intl.DateTimeFormat` anzulegen ist teuer, deshalb gibt es je Sprache und Form nur eines. */
function format(iso: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  const key = locale + JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) formatters.set(key, (formatter = new Intl.DateTimeFormat(locale, options)));
  return formatter.format(new Date(iso));
}

export function formatTime(iso: string, locale: string): string {
  return format(iso, locale, { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso: string, locale: string): string {
  return format(iso, locale, { dateStyle: 'medium', timeStyle: 'short' });
}

/** „Heute“, „Gestern“ oder ein Datum, für Trenner in Chat und Journal. */
export function formatDay(iso: string, locale: string, now: Date = new Date()): string {
  const days = daysFromToday(isoDate(new Date(iso)), now);
  if (days >= -1) {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
  }
  return format(iso, locale, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Gruppiert Einträge nach Kalendertag, in der gegebenen Reihenfolge. */
export function groupByDay<T>(items: readonly T[], at: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const day = isoDate(new Date(at(item)));
    const group = groups.get(day);
    if (group) group.push(item);
    else groups.set(day, [item]);
  }
  return [...groups.entries()];
}

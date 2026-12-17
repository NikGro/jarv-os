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

export function formatTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );
}

export function formatDateTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

/** „Heute“, „Gestern“ oder ein Datum, für Trenner in Chat und Journal. */
export function formatDay(iso: string, locale: string, now: Date = new Date()): string {
  const days = daysFromToday(isoDate(new Date(iso)), now);
  if (days >= -1) {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
  }
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(iso),
  );
}

/** Fälligkeit relativ zu heute: „heute“, „morgen“, „in 3 Tagen“, „vor 2 Tagen“. */
export function formatDue(date: string, locale: string, now: Date = new Date()): string {
  const days = daysFromToday(date, now);
  if (Math.abs(days) <= 6) {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
  }
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
    new Date(y, m - 1, d),
  );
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

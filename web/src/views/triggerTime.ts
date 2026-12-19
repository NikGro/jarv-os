/** Wochentage in der Reihenfolge Montag bis Sonntag (0 = Sonntag). */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function weekdayName(day: number, locale: string): string {
  // Der 4. Januar 2026 ist ein Sonntag.
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 0, 4 + day)),
  );
}

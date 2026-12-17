import { describe, expect, it } from 'vitest';
import { daysFromToday, formatDue, groupByDay, isoDate } from './format.js';

const today = new Date(2026, 11, 16, 15, 30);

describe('Datumshilfen', () => {
  it('rechnet Tage relativ zu heute', () => {
    expect(daysFromToday('2026-12-16', today)).toBe(0);
    expect(daysFromToday('2026-12-17', today)).toBe(1);
    expect(daysFromToday('2026-12-01', today)).toBe(-15);
    expect(daysFromToday('2027-01-01', today)).toBe(16);
  });

  it('beschreibt Fälligkeiten verständlich', () => {
    expect(formatDue('2026-12-16', 'de', today)).toBe('heute');
    expect(formatDue('2026-12-17', 'de', today)).toBe('morgen');
    expect(formatDue('2026-12-17', 'en', today)).toBe('tomorrow');
    expect(formatDue('2027-03-05', 'de', today)).toBe('5. März');
  });

  it('gruppiert nach Kalendertag', () => {
    const items = [
      new Date(2026, 11, 16, 9).toISOString(),
      new Date(2026, 11, 16, 18).toISOString(),
      new Date(2026, 11, 15, 9).toISOString(),
    ];
    expect(groupByDay(items, (i) => i).map(([day, group]) => [day, group.length])).toEqual([
      [isoDate(today), 2],
      ['2026-12-15', 1],
    ]);
  });
});

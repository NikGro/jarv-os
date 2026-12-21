import type { Repeat } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { fromWallClock, nextRun, wallClock } from './time.js';

const berlin = 'Europe/Berlin';
const at = (iso: string) => new Date(iso);

describe('Zeitrechnung', () => {
  it('rechnet zwischen Uhrzeit in einer Zeitzone und UTC um, auch über die Zeitumstellung', () => {
    expect(fromWallClock(2026, 1, 15, 7, 0, berlin).toISOString()).toBe('2026-01-15T06:00:00.000Z');
    expect(fromWallClock(2026, 7, 15, 7, 0, berlin).toISOString()).toBe('2026-07-15T05:00:00.000Z');
    // 2:30 gibt es am 29. März 2026 in Berlin nicht; es gilt die Zeit danach.
    expect(fromWallClock(2026, 3, 29, 2, 30, berlin).toISOString()).toBe(
      '2026-03-29T01:30:00.000Z',
    );
    expect(wallClock(at('2026-12-16T23:30:00Z'), berlin)).toMatchObject({
      day: 17,
      hour: 0,
      minute: 30,
      weekday: 4,
    });
  });

  it('findet den nächsten täglichen Lauf an den gewählten Wochentagen', () => {
    const weekdays: Repeat = { type: 'daily', time: '07:00', days: [1, 2, 3, 4, 5] };
    // Mittwoch, 16.12.2026, 08:00 in Berlin → Donnerstag 07:00
    expect(nextRun(weekdays, at('2026-12-16T07:00:00Z'), berlin, null)?.toISOString()).toBe(
      '2026-12-17T06:00:00.000Z',
    );
    // Freitag nach dem Lauf → Montag
    expect(nextRun(weekdays, at('2026-12-18T06:00:00Z'), berlin, null)?.toISOString()).toBe(
      '2026-12-21T06:00:00.000Z',
    );
    // Vor der Uhrzeit am selben Tag → heute
    expect(nextRun(weekdays, at('2026-12-16T05:00:00Z'), berlin, null)?.toISOString()).toBe(
      '2026-12-16T06:00:00.000Z',
    );
  });

  it('rechnet Cron-Zeitpläne in der eingestellten Zeitzone', () => {
    const monthly: Repeat = { type: 'cron', expression: '15 8 1 * *' };
    expect(nextRun(monthly, at('2026-06-02T00:00:00Z'), berlin, null)?.toISOString()).toBe(
      '2026-07-01T06:15:00.000Z',
    );
    expect(nextRun(monthly, at('2026-12-02T00:00:00Z'), berlin, null)?.toISOString()).toBe(
      '2027-01-01T07:15:00.000Z',
    );
  });

  it('läuft einmalige Zeitpläne nur einmal und Abstände ab dem letzten Lauf', () => {
    const once = { type: 'once', at: '2026-12-20T09:00:00+01:00' } as const;
    expect(nextRun(once, at('2026-12-16T00:00:00Z'), berlin, null)?.toISOString()).toBe(
      '2026-12-20T08:00:00.000Z',
    );
    expect(nextRun(once, at('2026-12-21T00:00:00Z'), berlin, at('2026-12-20T08:00:00Z'))).toBe(
      null,
    );
    const interval = { type: 'interval', minutes: 30 } as const;
    expect(
      nextRun(
        interval,
        at('2026-12-16T10:05:00Z'),
        berlin,
        at('2026-12-16T10:00:00Z'),
      )?.toISOString(),
    ).toBe('2026-12-16T10:30:00.000Z');
  });
});

it('führt einen Sonntagstermin bei doppelter Stunde genau einmal aus', () => {
  const repeat: Repeat = { type: 'daily', days: [0], time: '02:30' };
  const first = nextRun(repeat, at('2026-10-24T20:00:00Z'), berlin, null);
  expect(first?.toISOString()).toBe('2026-10-25T01:30:00.000Z');
  expect(nextRun(repeat, at('2026-10-25T01:30:00Z'), berlin, first)?.toISOString()).toBe(
    '2026-11-01T01:30:00.000Z',
  );
});

it.each([
  ['Europe/Berlin', '2026-03-29', '02:30'],
  ['Europe/Berlin', '2026-10-25', '02:30'],
  ['America/New_York', '2026-03-08', '02:30'],
  ['America/New_York', '2026-11-01', '01:30'],
] as const)('plant in %s am %s genau einen Lauf bei der Zeitumstellung', (zone, day, time) => {
  const [hour, minute] = time.split(':').map(Number);
  const start = new Date(day + 'T00:00:00Z');
  const schedules: Repeat[] = [
    { type: 'daily', time, days: [0] },
    { type: 'cron', expression: String(minute) + ' ' + String(hour) + ' * * 0' },
  ];
  for (const schedule of schedules) {
    const first = nextRun(schedule, start, zone, null);
    if (!first) throw new Error('Lauf fehlt');
    expect(first.toISOString().slice(0, 10)).toBe(day);
    const second = nextRun(schedule, first, zone, first);
    expect(second?.toISOString().slice(0, 10)).toBe(
      new Date(start.getTime() + 7 * 86400000).toISOString().slice(0, 10),
    );
  }
});

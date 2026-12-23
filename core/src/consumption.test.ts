import { expect, it } from 'vitest';
import { Meter } from './consumption.js';

const tokens = (input: number) => ({ input, cacheRead: 0, cacheWrite: 0, output: 0 });

it('zählt bei fortgesetzten Sitzungen nur, was dazukam', () => {
  const meter = new Meter(':memory:');
  expect(meter.since('neu', { opus: tokens(10) }, false)).toEqual({ opus: tokens(10) });
  expect(meter.since('neu', { opus: tokens(25), haiku: tokens(3) }, true)).toEqual({
    opus: tokens(15),
    haiku: tokens(3),
  });
  // Nach dem Leeren zählt der Anbieter von vorn.
  expect(meter.since('neu', { opus: tokens(4) }, true)).toEqual({ opus: tokens(4) });
  // Eine Sitzung aus der Zeit vor der Messung: Ihr Stand ist erst der Anfang.
  expect(meter.since('alt', { opus: tokens(900) }, true)).toEqual({});
  expect(meter.since('alt', { opus: tokens(910) }, true)).toEqual({ opus: tokens(10) });
});

it('fasst nach Zweck und Modell zusammen und vergisst Altes', () => {
  let now = new Date('2026-12-01T10:00:00Z');
  const meter = new Meter(':memory:', () => now);
  meter.record('chat', 'opus', tokens(5));
  now = new Date('2026-12-09T10:00:00Z');
  meter.record('chat', 'opus', tokens(1));
  meter.record('chat', 'opus', tokens(2));
  meter.record('sync', 'haiku', tokens(0));
  expect(meter.read(7)).toEqual([{ purpose: 'chat', model: 'opus', runs: 2, ...tokens(3) }]);
  expect(meter.read(30)).toMatchObject([{ input: 8 }]);
});

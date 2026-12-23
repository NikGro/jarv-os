import type { Consumption } from '@jarvos/schema';
import { expect, it } from 'vitest';
import { sharesByPurpose } from './shares';

const entry = (data: Partial<Consumption>): Consumption => ({
  purpose: 'chat',
  model: 'groß',
  runs: 1,
  input: 0,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
  ...data,
});

it('gewichtet die Token-Arten und zählt Modelle desselben Zwecks zusammen', () => {
  const shares = sharesByPurpose([
    entry({ purpose: 'sync', input: 100 }),
    entry({ model: 'klein', input: 50 }),
    entry({ output: 50 }),
  ]);
  expect(shares.map(({ purpose, share }) => [purpose, share])).toEqual([
    ['chat', 0.75],
    ['sync', 0.25],
  ]);
  expect(shares[0]?.models.map(({ model }) => model)).toEqual(['groß', 'klein']);
  expect(sharesByPurpose([])).toEqual([]);
});

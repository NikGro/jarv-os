import { expect, it } from 'vitest';
import { isNewer } from './version';
it.each([
  ['1.1.6', '1.1.5', false],
  ['1.1.6', '1.1.6', false],
  ['1.1.6', '1.1.10', true],
  ['1.1.10', '1.1.9', false],
  ['2026.12.11', '2026.12.11', false],
  ['2026.12.11', '2027.1.1', true],
  ['1.2', '1.2.0', false],
  ['', '1.2.0', false],
] as const)('zeigt bei %s nur neuere Versionen %s an', (before, after, show) => {
  expect(isNewer(before, after)).toBe(show);
});

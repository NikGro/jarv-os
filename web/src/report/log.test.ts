import { expect, it } from 'vitest';
import { withoutTraces } from './log';

it('nimmt Adressen und Kennungen aus dem Protokoll', () => {
  expect(
    withoutTraces(
      'bei http://10.3.1.22:8080/assets/a.js:1:2, 192.168.0.4, 5f0c9d1e-8c1b-4b52-9d6e-0a1b2c3d4e5f',
    ),
  ).toBe('bei …/assets/a.js:1:2, …, …');
});

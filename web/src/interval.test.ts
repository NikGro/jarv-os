import { createTranslator } from '@jarvos/i18n';
import { expect, it } from 'vitest';
import { describeInterval } from './interval';

it('nennt denselben Takt überall gleich', () => {
  const texts = [1, 30, 60, 90, 120, 1440, 2880].map((minutes) =>
    describeInterval(minutes, createTranslator('de')),
  );
  expect(texts).toEqual([
    'Jede Minute',
    'Alle 30 Minuten',
    'Jede Stunde',
    'Alle 90 Minuten',
    'Alle 2 Stunden',
    'Jeden Tag',
    'Alle 2 Tage',
  ]);
});

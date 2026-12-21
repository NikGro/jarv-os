import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS, stepsFor } from './steps';

describe('stepsFor', () => {
  it('führt die erste Person durch alles', () => {
    expect(stepsFor(false)).toEqual([...ONBOARDING_STEPS]);
  });

  it('überspringt nur die bereits verbundene KI', () => {
    expect(stepsFor(true)).toEqual([
      'welcome',
      'appearance',
      'permissions',
      'creature',
      'hatching',
      'migration',
      'time',
      'done',
    ]);
  });
});

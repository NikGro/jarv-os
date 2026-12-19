import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS, stepsFor } from './steps';

describe('stepsFor', () => {
  it('führt die erste Person durch alles', () => {
    expect(stepsFor({ first: true, connected: false })).toEqual([...ONBOARDING_STEPS]);
  });

  it('lässt Gemeinsames und eine bestehende Verbindung aus', () => {
    expect(stepsFor({ first: false, connected: true })).toEqual([
      'welcome',
      'appearance',
      'permissions',
      'hatching',
      'migration',
      'done',
    ]);
  });
});

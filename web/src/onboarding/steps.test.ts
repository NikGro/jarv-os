import { describe, expect, it } from 'vitest';
import { nextStep, ONBOARDING_STEPS, previousStep, resumeStep, type OnboardingStep } from './steps';

function path(connected: boolean): OnboardingStep[] {
  const steps: OnboardingStep[] = ['welcome'];
  while (steps.at(-1) !== 'done') steps.push(nextStep(steps.at(-1) ?? 'done', connected));
  return steps;
}

describe('Schritte des Onboardings', () => {
  it('führen mit KI-Anbieter durch alles, ohne ihn an Import und Hatching vorbei', () => {
    expect(path(true)).toEqual([...ONBOARDING_STEPS]);
    expect(path(false)).toEqual([
      'welcome',
      'appearance',
      'permissions',
      'creature',
      'claude',
      'time',
      'done',
    ]);
  });

  it('gehen nach einem Neuladen weiter, ohne Verbindung beim Verbinden', () => {
    expect(resumeStep(null, true)).toBe('welcome');
    expect(resumeStep('hatching', true)).toBe('hatching');
    expect(resumeStep('hatching', false)).toBe('claude');
  });

  it('lassen sich nur vor dem Kennenlernen korrigieren', () => {
    expect(ONBOARDING_STEPS.filter((step) => previousStep(step))).toEqual([
      'permissions',
      'creature',
      'claude',
      'migration',
    ]);
  });
});

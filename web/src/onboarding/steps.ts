/** Alle Schritte des Onboardings in ihrer Reihenfolge. */
export const ONBOARDING_STEPS = [
  'welcome',
  'appearance',
  'permissions',
  'creature',
  'claude',
  'migration',
  'hatching',
  'time',
  'done',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export function stepsFor(connected: boolean): OnboardingStep[] {
  return ONBOARDING_STEPS.filter((step) => step !== 'claude' || !connected);
}

export function resumeStep(steps: readonly OnboardingStep[], saved: string | null): OnboardingStep {
  const previous = ONBOARDING_STEPS.findIndex((step) => step === saved);
  return steps.find((step) => ONBOARDING_STEPS.indexOf(step) >= previous) ?? 'welcome';
}

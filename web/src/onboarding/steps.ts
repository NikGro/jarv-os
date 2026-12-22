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

/** Import und Hatching brauchen einen verbundenen KI-Anbieter. */
function available(step: OnboardingStep, connected: boolean): boolean {
  return connected || (step !== 'migration' && step !== 'hatching');
}

/** Der gespeicherte Schritt; fehlt ihm die Verbindung, geht es beim Verbinden weiter. */
export function resumeStep(saved: string | null, connected: boolean): OnboardingStep {
  const step = ONBOARDING_STEPS.find((name) => name === saved) ?? 'welcome';
  return available(step, connected) ? step : 'claude';
}

export function nextStep(step: OnboardingStep, connected: boolean): OnboardingStep {
  const later = ONBOARDING_STEPS.slice(ONBOARDING_STEPS.indexOf(step) + 1);
  return later.find((name) => available(name, connected)) ?? 'done';
}

/** Nur zum Korrigieren: Der Weg führt nach vorn, und hinter das Kennenlernen geht es nicht zurück. */
export function previousStep(step: OnboardingStep): OnboardingStep | null {
  const index = ONBOARDING_STEPS.indexOf(step);
  if (index < 2 || index >= ONBOARDING_STEPS.indexOf('hatching')) return null;
  return ONBOARDING_STEPS[index - 1] ?? null;
}

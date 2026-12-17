/** Alle Schritte des Onboardings in ihrer Reihenfolge. */
export const ONBOARDING_STEPS = [
  'welcome',
  'appearance',
  'profile',
  'claude',
  'creature',
  'character',
  'time',
  'done',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Was für alle gilt (Aussehen und Art des Wesens, Zeit) richtet nur die erste Person ein. */
const shared = new Set<OnboardingStep>(['creature', 'character', 'time']);

/**
 * Die Schritte für eine Person: Wer als Erstes ankommt, richtet auch das Gemeinsame ein;
 * wer später dazukommt, nur das Eigene. Claude kommt nur dran, solange es nicht verbunden ist.
 */
export function stepsFor({
  first,
  connected,
}: {
  first: boolean;
  connected: boolean;
}): OnboardingStep[] {
  return ONBOARDING_STEPS.filter(
    (step) => (first || !shared.has(step)) && !(step === 'claude' && connected),
  );
}

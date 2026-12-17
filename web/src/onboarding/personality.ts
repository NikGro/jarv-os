import type { MessageKey } from '@jarvos/i18n';

/** Eine Frage im Persönlichkeits-Chat mit ihren Antworten zum Antippen. */
export interface PersonalityQuestion {
  question: MessageKey;
  answers: readonly { id: PersonalityAnswer; label: MessageKey }[];
}

export type PersonalityAnswer =
  | 'du'
  | 'sie'
  | 'warm'
  | 'plain'
  | 'playful'
  | 'short'
  | 'long'
  | 'emoji_yes'
  | 'emoji_some'
  | 'emoji_no';

export const PERSONALITY_QUESTIONS: readonly PersonalityQuestion[] = [
  {
    question: 'onboarding.character.q_address',
    answers: [
      { id: 'du', label: 'onboarding.character.a_du' },
      { id: 'sie', label: 'onboarding.character.a_sie' },
    ],
  },
  {
    question: 'onboarding.character.q_tone',
    answers: [
      { id: 'warm', label: 'onboarding.character.a_warm' },
      { id: 'plain', label: 'onboarding.character.a_plain' },
      { id: 'playful', label: 'onboarding.character.a_playful' },
    ],
  },
  {
    question: 'onboarding.character.q_length',
    answers: [
      { id: 'short', label: 'onboarding.character.a_short' },
      { id: 'long', label: 'onboarding.character.a_long' },
    ],
  },
  {
    question: 'onboarding.character.q_emoji',
    answers: [
      { id: 'emoji_yes', label: 'onboarding.character.a_emoji_yes' },
      { id: 'emoji_some', label: 'onboarding.character.a_emoji_some' },
      { id: 'emoji_no', label: 'onboarding.character.a_emoji_no' },
    ],
  },
];

/**
 * Macht aus den Antworten den Charakter des Agenten: je Antwort ein Satz in der Sprache
 * der Oberfläche, dazu der freie Wunsch. So steht es danach im Gedächtnis.
 */
export function characterText(
  answers: readonly PersonalityAnswer[],
  extra: string,
  t: (key: MessageKey) => string,
): string {
  const lines = answers.map((answer) => t(`character.${answer}`));
  if (extra.trim()) lines.push(extra.trim());
  return lines.map((line) => `- ${line}`).join('\n');
}

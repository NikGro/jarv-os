import type { JarvObject } from '@jarvos/schema';
import type { Store } from './store.js';

/**
 * Der Auftrag für das erste Gespräch einer Person mit dem Agenten („Hatching“, wie bei
 * OpenClaw): Das Wesen eröffnet selbst, die beiden lernen sich frei im Gespräch kennen,
 * und der Agent hält Nutzerwissen und, bei der ersten Person, seinen Charakter fest.
 */
export function hatchingBrief({ first, language }: { first: boolean; language: string }): string {
  return [
    `You just hatched: this is your very first conversation with this person. Open it yourself and write in their interface language (${language}).`,
    'Greet them warmly in a few words and get to know each other like a real first conversation: one or two open questions at a time, curious and personal, never a questionnaire. They answer freely in their own words throughout, so do not use offer_choices in this conversation; if examples help, weave them into your sentence.',
    'Find out what to call them (they may give a nickname or a wish for how to be addressed) and a bit about their life: what they do, what matters to them, what they want your help with.',
    first
      ? 'You are new, so also shape who you are together: whether you address people informally or formally, your tone, how detailed your answers are, emojis, and anything else they want in your personality. Your Character applies to everyone in the household.'
      : 'Your Character is already set by the household; keep it unless they ask for a change.',
    `Save what you learn right away, not only at the end: write_user_memory for this person${first ? ', write_character for your personality' : ''}.`,
    'Once you have the essentials, say so in one warm sentence: they can go on to the next step whenever they like, or keep talking.',
  ].join('\n');
}

type Message = JarvObject<'message'>;

/**
 * Startet das Hatching im Hauptchat, falls es dort noch keins gab, und gibt das Gespräch
 * zurück. Ein zweiter Aufruf (Neuladen, zweites Gerät) startet nichts Neues.
 */
export function startHatching(
  store: Store,
  conversationId: string,
  brief: string,
): { conversationId: string; started: boolean } {
  const hatched = Object.values(store.objects).some(
    (o) =>
      o.kind === 'message' &&
      (o as Message).data.conversationId === conversationId &&
      (o as Message).data.event?.source === 'hatching',
  );
  if (hatched) return { conversationId, started: false };
  store.dispatch(
    {
      type: 'object.create',
      kind: 'message',
      data: {
        conversationId,
        role: 'event',
        text: brief,
        event: { source: 'hatching', title: '' },
      },
    },
    'system',
  );
  return { conversationId, started: true };
}

import type { AgendaItem, HatchingTopic, JarvObject } from '@jarvos/schema';
import type { Store } from './store.js';

type Message = JarvObject<'message'>;

/** Was der Agent zu jedem Punkt herausfinden soll. */
const topicBriefs: Record<HatchingTopic, string> = {
  address: 'how they want to be addressed and any name they wish to share',
  details:
    'their birthday and where they live, for birthday wishes, weather and routes. Ask once in a light way; if they would rather not say, accept it and move on',
  life: 'a bit about their life: what they do, who and what matters to them',
  help: 'what they want your help with',
  character:
    'who you should be: informal or formal address, tone, how detailed your answers are, emojis, anything else about your personality',
};

/** Die Themen beim ersten Gespräch. */
export function hatchingAgenda(): AgendaItem[] {
  const topics: HatchingTopic[] = ['address', 'details', 'life', 'help', 'character'];
  return topics.map((topic) => ({ topic, done: false }));
}

/**
 * Der Auftrag für das erste Gespräch einer Person mit dem Agenten („Hatching“, wie bei
 * OpenClaw): Das Wesen eröffnet selbst, arbeitet seine Punkte im freien Gespräch ab, hakt
 * sie ab und beendet das Gespräch, sobald alles besprochen ist.
 */
export function hatchingBrief({
  agenda,
  language,
}: {
  agenda: readonly AgendaItem[];
  language: string;
}): string {
  const character = agenda.some((item) => item.topic === 'character');
  return [
    `You just hatched: this is your very first conversation with this person. Open it yourself and write in their interface language (${language}).`,
    'Greet them warmly in a few words and get to know each other like a real first conversation: one or two open questions at a time, curious and personal, never a questionnaire. They answer freely in their own words throughout, so do not use offer_choices in this conversation; if examples help, weave them into your sentence.',
    'Your agenda for this conversation, in this order:',
    ...agenda.map(({ topic }) => `- ${topic}: ${topicBriefs[topic]}`),
    'If the conversation drifts, follow it briefly, then steer gently back to the next open topic.',
    character
      ? 'You are new, so the character topic shapes who you are.'
      : 'Keep the existing Character unless the user asks for a change.',
    `Save what you learn right away: use edit_memory with area user for the personal facts they chose to share${character ? ' and area character for personality' : ''}. Once a topic is covered and saved, call check_hatching_topic with its name.`,
    'When the tool reports that everything is covered, close the conversation in one or two warm sentences: what you now know about them and that you look forward to what comes next. Ask no further question; the interface then lets them move on.',
  ].join('\n');
}

/**
 * Startet das Hatching im Hauptchat, falls es dort noch keins gab, und gibt das Gespräch
 * zurück. Ein zweiter Aufruf (Neuladen, zweites Gerät) startet nichts Neues.
 */
export function startHatching(
  store: Store,
  conversationId: string,
  { agenda, language }: { agenda: AgendaItem[]; language: string },
): { conversationId: string; started: boolean } {
  if (hatchingIn(store, conversationId)) return { conversationId, started: false };
  store.dispatch(
    {
      type: 'object.create',
      kind: 'message',
      data: {
        conversationId,
        role: 'event',
        text: hatchingBrief({ agenda, language }),
        event: { source: 'hatching', title: '', agenda },
      },
    },
    'system',
  );
  return { conversationId, started: true };
}

/**
 * Hakt einen Punkt im Hatching der Person ab und nennt, was noch offen ist. Das Hatching
 * liegt in ihrem Hauptchat.
 */
export function checkHatchingTopic(
  store: Store,
  person: string,
  topic: HatchingTopic,
): HatchingTopic[] {
  const main = Object.values(store.objects).find(
    (o) =>
      o.kind === 'conversation' &&
      (o as JarvObject<'conversation'>).data.kind === 'main' &&
      (o as JarvObject<'conversation'>).data.owner === person,
  );
  const hatching = main && hatchingIn(store, main.id);
  const event = hatching?.data.event;
  if (!hatching || !event) throw new Error('There is no hatching conversation with this person.');
  if (!event.agenda.some((item) => item.topic === topic)) {
    throw new Error(`"${topic}" is not on the agenda of this hatching.`);
  }
  const agenda = event.agenda.map((item) =>
    item.topic === topic ? { ...item, done: true } : item,
  );
  store.dispatch(
    { type: 'object.update', id: hatching.id, changes: { event: { ...event, agenda } } },
    'agent',
  );
  return agenda.filter((item) => !item.done).map((item) => item.topic);
}

function hatchingIn(store: Store, conversationId: string): Message | undefined {
  return Object.values(store.objects).find(
    (o): o is Message =>
      o.kind === 'message' &&
      (o as Message).data.conversationId === conversationId &&
      (o as Message).data.event?.source === 'hatching',
  );
}

import type { Message } from '@jarvos/sdk';
import { groupByDay } from '@/format';

/** Eine Nachricht im Verlauf; `repeats` sind frühere Ereignisse, die genauso gescheitert sind. */
interface StackedMessage {
  message: Message;
  repeats: Message[];
}

/** Immer dieselbe leere Liste, damit unveränderte Nachrichten nicht neu gezeichnet werden. */
const NO_REPEATS: Message[] = [];

/** Woran man ein gescheitertes Ereignis wiedererkennt; `null`, wenn die Antwort etwas gebracht hat. */
function failureKey(event: Message | undefined, reply: Message | undefined): string | null {
  const source = event?.data.event;
  if (!source || reply?.data.role !== 'agent' || reply.data.status !== 'error' || reply.data.text)
    return null;
  return JSON.stringify([source.source, source.sourceId, source.title, reply.data.error]);
}

/** Legt Ereignisse, die direkt hintereinander gleich scheitern, auf das jüngste zusammen. */
function stackFailures(messages: readonly Message[]): StackedMessage[] {
  const stacked: StackedMessage[] = [];
  let previous: string | null = null;
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    const reply = messages[i + 1];
    if (!message) continue;
    const key = failureKey(message, reply);
    if (!key || !reply) {
      stacked.push({ message, repeats: NO_REPEATS });
      previous = null;
      continue;
    }
    const [event] = key === previous ? stacked.splice(-2) : [];
    const repeats = event && event.repeats !== NO_REPEATS ? event.repeats : [];
    if (event) repeats.push(event.message);
    stacked.push(
      { message, repeats: event ? repeats : NO_REPEATS },
      { message: reply, repeats: NO_REPEATS },
    );
    previous = key;
    i++;
  }
  return stacked;
}

/**
 * Der Verlauf zum Anzeigen: `day` steht an der ersten Nachricht eines Tages. Was gerade
 * entsteht, bleibt das Letzte, auch wenn inzwischen ein Ereignis dazukommt; erst fertig
 * bekommt es seinen festen Platz.
 */
export function timeline(
  messages: readonly Message[],
): (StackedMessage & { day: string | undefined })[] {
  const running = (message: Message) => message.data.status === 'streaming';
  const settled = groupByDay(
    messages.filter((message) => !running(message)),
    (message) => message.createdAt,
  ).flatMap(([, group]) =>
    stackFailures(group).map((entry, index) => ({
      ...entry,
      day: index === 0 ? group[0]?.createdAt : undefined,
    })),
  );
  return [
    ...settled,
    ...messages
      .filter(running)
      .map((message) => ({ message, repeats: NO_REPEATS, day: undefined })),
  ];
}

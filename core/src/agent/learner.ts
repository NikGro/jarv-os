import { externalTool } from './policy.js';
import type { JarvObject, Learned } from '@jarvos/schema';
import type { Jobs } from '../jobs.js';
import { excerpt, type Journal } from '../journal.js';
import type { Knowledge } from '../knowledge.js';
import type { Skills } from '../skills.js';
import type { Store } from '../store.js';
import { skillsOverview } from './prompt.js';
import type { AgentProvider, AgentTool, RunContext } from './provider.js';

/** So lange muss ein Gespräch nach einer Antwort still sein, bevor der Wächter darauf schaut. */
export const LEARN_DELAY_MS = 2 * 60_000;
/** Höchstens so viele der jüngsten Nachrichten liest er auf einmal. */
export const LEARN_MESSAGES = 12;
/** So lang wird eine einzelne Nachricht im Verlauf für den Wächter höchstens. */
const MESSAGE_LIMIT = 2000;

/** Die Werkzeuge des Wächters und was ihr Aufruf als „gelernt“ bedeutet. */
const learning: Record<string, (args: Record<string, unknown>) => Learned | null> = {
  edit_memory: (args) => ({ kind: args.area === 'memory' ? 'memory' : 'user', name: '' }),
  write_skill: (args) => ({ kind: 'skill', name: typeof args.name === 'string' ? args.name : '' }),
  read_skill: () => null,
};

type Message = JarvObject<'message'>;

export interface LearnerOptions {
  store: Store;
  knowledge: Knowledge;
  skills: Skills;
  /** Hierhin schreibt er die Zusammenfassung des Gesprächs. */
  journal: Journal;
  provider: AgentProvider;
  /** Jeder Durchgang erscheint als Job, z. B. im Arbeitsplatz. */
  jobs: Jobs;
  /** Alle Werkzeuge des Agenten; der Wächter nimmt sich daraus die fürs Lernen. */
  tools: readonly AgentTool[];
  delayMs?: number;
}

function line(message: Message): string {
  const { role, text, event, tools } = message.data;
  const body = text.length > MESSAGE_LIMIT ? `${text.slice(0, MESSAGE_LIMIT)} …` : text;
  if (role === 'user') return `User: ${body}`;
  if (role === 'event') return `Event (${event?.source ?? 'unknown'}): ${body}`;
  const used = tools.length > 0 ? ` [tools used: ${[...new Set(tools)].join(', ')}]` : '';
  return `Agent${used}: ${body}`;
}

function systemPrompt(knowledge: Knowledge, skills: Skills, person: string | null): string {
  const memory = person ? knowledge.read('user', person) : '';
  const { limit } = knowledge.usage('user', person);
  return [
    'You are the learning watcher of Jarv-OS. You review a finished exchange between the agent and a person and store what is worth keeping, so the agent knows it next time.',
    `- Facts and preferences about the person belong in User. Use edit_memory with area user to change one entry and stay under ${String(limit)} characters.`,
    '- Short facts about the environment, conventions or lessons belong in Memory (2500 characters). Use edit_memory with area memory. Put repeatable procedures and detailed lessons in skills. Read a skill with read_skill before updating it.',
    '- The main agent records explicit decisions. Do not copy decisions into User or Memory.',
    '- Small talk, one-off questions and anything already stored: leave it. Most exchanges teach nothing; then store nothing.',
    '- End the review without writing a conversation summary.',
    person
      ? `## User memory (current)\n${memory || '(empty)'}`
      : 'This conversation belongs to nobody in particular: there is no per-person memory.',
    `## Memory (current)\n${knowledge.read('memory') || '(empty)'}`,
    `## Skills\n${skillsOverview(skills)}`,
  ].join('\n\n');
}

/**
 * Der Lern-Wächter: Ist ein Gespräch nach einer Antwort eine Weile still, liest ein schnelles
 * Modell die neuen Nachrichten und legt ab, was bleiben soll, im Nutzer-Gedächtnis der Person
 * oder als Skill. Was er abgelegt hat, steht an der letzten Antwort und erscheint dort im Chat.
 * Der Wortlaut des Gesprächs kommt mit einem Auszug der Anfrage ins Journal und steht dort
 * zur Suche dazu.
 */
export class Learner {
  readonly #options: Required<LearnerOptions>;
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Je Gespräch der Zeitpunkt der letzten Nachricht, die er schon gelesen hat. */
  readonly #reviewed = new Map<string, string>();
  readonly #closed = new AbortController();

  constructor(options: LearnerOptions) {
    this.#options = { delayMs: LEARN_DELAY_MS, ...options };
  }

  /** Nach einer fertigen Antwort: Bleibt es still, schaut der Wächter auf das Gespräch. */
  schedule(conversationId: string): void {
    clearTimeout(this.#timers.get(conversationId));
    const timer = setTimeout(() => {
      this.#timers.delete(conversationId);
      void this.review(conversationId);
    }, this.#options.delayMs);
    timer.unref();
    this.#timers.set(conversationId, timer);
  }

  /**
   * Liest die noch ungelesenen Nachrichten eines Gesprächs, legt Gelerntes ab und schreibt
   * den Wortlaut ins Journal.
   */
  async review(conversationId: string): Promise<void> {
    const { store, knowledge, skills, journal, provider, tools, jobs } = this.#options;
    const conversation = store.get(conversationId) as JarvObject<'conversation'> | undefined;
    if (conversation?.kind !== 'conversation' || this.#closed.signal.aborted) return;
    const since = this.#reviewed.get(conversationId) ?? journal.summarizedAt(conversationId) ?? '';
    const unread = store
      .messages(conversationId)
      .filter((m) => m.data.status === 'done')
      .filter((m) => m.createdAt > since)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const messages = unread.slice(-LEARN_MESSAGES);
    const reply = messages.findLast((m) => m.data.role === 'agent');
    const last = messages.at(-1);
    if (!reply || !last) return;
    this.#reviewed.set(conversationId, last.createdAt);
    const job = jobs.watcherStarted(
      conversationId,
      'learning',
      `${String(messages.length)} new messages in "${conversation.data.title}"`,
    );

    const learned: Learned[] = [];
    const external =
      conversation.data.sessionExternal === true ||
      (conversation.data.sessionId !== null && conversation.data.sessionExternal !== false) ||
      messages.some(
        ({ data }) =>
          data.event?.payload ||
          ['connector', 'process', 'webhook', 'watcher', 'schedule'].includes(
            data.event?.source ?? '',
          ) ||
          data.tools.some(externalTool),
      );
    const watched = external
      ? []
      : tools.flatMap((tool) => {
          const describe = learning[tool.name];
          if (!describe) return [];
          return [
            {
              ...tool,
              run: async (args: Record<string, unknown>, context: RunContext) => {
                if (tool.name === 'edit_memory' && args.area === 'character')
                  throw new Error('The learning watcher edits User and Memory entries.');
                const result = await tool.run(args, context);
                const entry = describe(args);
                if (entry && !learned.some((l) => l.kind === entry.kind && l.name === entry.name)) {
                  learned.push(entry);
                }
                return result;
              },
            } satisfies AgentTool,
          ];
        });
    const context: RunContext = {
      person: conversation.data.owner,
      conversationId,
      signal: this.#closed.signal,
      attach: () => undefined,
      offerChoices: () => undefined,
      gesture: () => undefined,
    };

    let failed = false;
    if (watched.length) {
      failed = true;
      try {
        for await (const output of provider.run({
          prompt: `The exchange to review:\n\n${messages.map(line).join('\n\n')}`,
          systemPrompt: systemPrompt(knowledge, skills, conversation.data.owner),
          sessionId: null,
          tools: watched,
          context,
          signal: this.#closed.signal,
          model: 'fast',
          standalone: true,
        })) {
          if (output.type === 'done') {
            failed = false;
            break;
          }
          if (output.type === 'error') {
            console.error(`Lern-Wächter fehlgeschlagen (${output.reason}): ${output.detail}`);
            failed = true;
            break;
          }
        }
      } catch (error) {
        console.error('Lern-Wächter abgebrochen', error);
        failed = true;
      }
    }
    jobs.watcherEnded(
      job,
      failed ? 'failed' : 'done',
      failed
        ? 'Review incomplete.'
        : learned.length > 0
          ? learned
              .map((l) =>
                l.kind === 'skill'
                  ? `Skill: ${l.name}`
                  : l.kind === 'memory'
                    ? 'Memory'
                    : 'User memory',
              )
              .join('\n')
          : 'Nothing new to keep.',
      { quiet: learned.length === 0 },
    );
    // Ohne Modell steht wenigstens die erste Anfrage da.
    const opener = unread.find((m) => m.data.role !== 'agent');
    journal.add({
      kind: 'conversation',
      channel: conversation.data.channel,
      conversationId,
      subject: conversation.data.kind === 'main' ? '' : conversation.data.title,
      summary: excerpt(opener?.data.event?.title || opener?.data.text || reply.data.text),
      detail: unread.map(line).join('\n\n'),
    });

    if (learned.length > 0 && store.get(reply.id)) {
      store.dispatch(
        {
          type: 'object.update',
          id: reply.id,
          changes: { learned: [...reply.data.learned, ...learned] },
        },
        'agent',
      );
    }
  }

  close(): void {
    this.#closed.abort();
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }
}

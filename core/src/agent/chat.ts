import type { JarvObject } from '@jarvos/schema';
import type { Journal } from '../journal.js';
import type { Knowledge } from '../knowledge.js';
import type { Notebook } from '../notebook.js';
import type { Store } from '../store.js';
import { buildSystemPrompt } from './prompt.js';
import type { AgentProvider, AgentTool } from './provider.js';

export interface ChatServiceOptions {
  store: Store;
  knowledge: Knowledge;
  journal: Journal;
  notebook: Notebook;
  provider: AgentProvider;
  tools: readonly AgentTool[];
  /** Wie oft eine wachsende Antwort höchstens gespeichert und verteilt wird. */
  flushIntervalMs?: number;
  now?: () => Date;
}

/**
 * Verbindet Gespräche mit dem Agenten: Jede neue Nachricht des Nutzers startet einen Lauf.
 * Die Antwort entsteht als eigenes Objekt und wird live fortgeschrieben.
 * Pro Gespräch läuft immer nur ein Lauf; weitere Nachrichten warten in einer Schlange.
 * Jeder abgeschlossene Lauf landet als Eintrag im Journal.
 */
export class ChatService {
  readonly #options: Required<ChatServiceOptions>;
  readonly #queues = new Map<string, Promise<void>>();
  readonly #unsubscribe: () => void;
  readonly #abort = new AbortController();

  constructor(options: ChatServiceOptions) {
    this.#options = { flushIntervalMs: 100, now: () => new Date(), ...options };
    this.#unsubscribe = this.#options.store.subscribe(({ event }) => {
      if (event.type !== 'object.created' || event.object.kind !== 'message') return;
      const message = event.object as JarvObject<'message'>;
      if (message.data.role === 'user') this.#enqueue(message);
    });
  }

  /** Das Standardgespräch in Web und App. Wird beim ersten Start angelegt. */
  ensureConversation(): string {
    const { store } = this.#options;
    const existing = Object.values(store.objects).find((o) => o.kind === 'conversation');
    if (existing) return existing.id;
    return store.dispatch({ type: 'object.create', kind: 'conversation', data: {} }, 'system').id;
  }

  /** Wartet, bis alle angefangenen Läufe fertig sind. */
  async idle(): Promise<void> {
    await Promise.all(this.#queues.values());
  }

  close(): void {
    this.#unsubscribe();
    this.#abort.abort();
  }

  #enqueue(message: JarvObject<'message'>): void {
    const key = message.data.conversationId;
    const previous = this.#queues.get(key) ?? Promise.resolve();
    const next = previous.then(() => this.#respond(message));
    this.#queues.set(key, next);
    void next.finally(() => {
      if (this.#queues.get(key) === next) this.#queues.delete(key);
    });
  }

  async #respond(message: JarvObject<'message'>): Promise<void> {
    const { store, knowledge, journal, notebook, provider, tools, flushIntervalMs, now } =
      this.#options;
    const { conversationId } = message.data;
    const conversation = store.get(conversationId) as JarvObject<'conversation'> | undefined;
    if (!conversation) return;

    const replyId = store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: { conversationId, role: 'agent', text: '', status: 'streaming' },
      },
      'agent',
    ).id;

    let text = '';
    let lastFlush = 0;
    const flush = (changes: Record<string, unknown> = {}) => {
      if (!store.get(replyId)) return;
      store.dispatch(
        { type: 'object.update', id: replyId, changes: { text, ...changes } },
        'agent',
      );
      lastFlush = Date.now();
    };

    const agentName =
      Object.values(store.objects).find((o): o is JarvObject<'creature'> => o.kind === 'creature')
        ?.data.name ?? 'Jarv';

    try {
      for await (const output of provider.run({
        prompt: message.data.text,
        systemPrompt: buildSystemPrompt({ agentName, knowledge, journal, notebook, now: now() }),
        sessionId: conversation.data.sessionId,
        tools,
        signal: this.#abort.signal,
      })) {
        switch (output.type) {
          case 'text':
            text += output.delta;
            if (Date.now() - lastFlush >= flushIntervalMs) flush();
            break;
          case 'done':
            flush({ status: 'done' });
            journal.add({
              channel: conversation.data.channel,
              request: message.data.text,
              response: text,
            });
            if (store.get(conversationId)) {
              store.dispatch(
                {
                  type: 'object.update',
                  id: conversationId,
                  changes: { sessionId: output.sessionId },
                },
                'agent',
              );
            }
            return;
          case 'error':
            console.error(`Agent-Lauf fehlgeschlagen (${output.reason}): ${output.detail}`);
            flush({ status: 'error', error: output.reason });
            return;
        }
      }
      // Lauf endete ohne Abschluss, z. B. weil der Core beendet wird.
      flush({ status: 'error', error: 'failed' });
    } catch (error) {
      console.error('Agent-Lauf abgebrochen', error);
      flush({ status: 'error', error: 'failed' });
    }
  }
}

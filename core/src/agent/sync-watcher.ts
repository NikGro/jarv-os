import type { JarvObject } from '@jarvos/schema';
import { z } from 'zod';
import type { Jobs } from '../jobs.js';
import type { Store } from '../store.js';
import { defineTool, type AgentProvider, type AgentTool, type RunContext } from './provider.js';

/** Werkzeuge, mit denen der Agent an den Wegen von Jarv-OS vorbei arbeiten kann. */
const WATCHED = new Set(['run_command', 'start_background_process', 'write_file']);
/** So viele Aufrufe merkt er sich je Gespräch bis zur nächsten Prüfung. */
const MAX_CALLS = 40;
/** So lang wird ein Aufruf für die Prüfung höchstens. */
const CALL_LIMIT = 600;
/** So viele Hinweise warten je Gespräch höchstens auf den nächsten Lauf. */
const MAX_NOTES = 5;

const SYSTEM_PROMPT = [
  'You are the sync watcher of Jarv-OS: you keep what the agent does in sync with the interface. Jarv-OS shows everything the agent does in its interface, but only when the agent uses the intended Jarv-OS ways. You check the workspace calls of one run against these ways. You are sober and brief; nobody but the agent reads your notes.',
  '## Intended ways',
  '- Anything recurring or at a set time: create_schedule. Not crontab, systemd timers, `at` or sleep loops.',
  '- Waiting for a change or an event: create_watcher. Not polling loops or inotifywait in the background.',
  '- Long-running commands: start_background_process. Not nohup, `&`, screen or tmux.',
  '- To-dos and plans: create_task. Not todo files.',
  '- Facts about the person: write_user_memory. Reusable procedures and lessons: write_skill. Not notes or learnings files.',
  '- Files meant for the person: inside the home directory, where they see them under Files. Not /tmp or hidden directories.',
  '- Passwords and keys: never in plain files or command lines.',
  '## Your task',
  'For every clear deviation, call note_deviation once with one sentence: what was done, the intended way, and what the person misses because of it (e.g. "not visible in the interface"). If the person explicitly asked for exactly this, it is no deviation. Ordinary commands (listing, reading, installing packages, running scripts) are fine. Most runs have no deviation; then do nothing.',
].join('\n');

type Message = JarvObject<'message'>;

interface Call {
  tool: string;
  args: string;
}

export interface SyncWatcherOptions {
  store: Store;
  provider: AgentProvider;
  jobs: Jobs;
}

/**
 * Der Synchronitäts-Wächter: Er hält Oberfläche und Tun des Agenten in Einklang. Er liest mit, was der Agent im Arbeitsplatz tut, und prüft nach jeder
 * Antwort mit einem schnellen Modell, ob er dabei an den Wegen von Jarv-OS vorbeigearbeitet
 * hat (crontab statt Zeitplan, Notizdatei statt Skill …). Hinweise bekommt der Agent beim
 * nächsten Lauf im selben Gespräch; er entscheidet selbst, was er damit macht. Jeder
 * Durchgang erscheint als Job.
 */
export class SyncWatcher {
  readonly #options: SyncWatcherOptions;
  readonly #calls = new Map<string, Call[]>();
  readonly #notes = new Map<string, string[]>();
  readonly #closed = new AbortController();

  constructor(options: SyncWatcherOptions) {
    this.#options = options;
  }

  /** Gibt die Werkzeuge so zurück, dass der Wächter ihre Aufrufe im Arbeitsplatz mitliest. */
  watch(tools: readonly AgentTool[]): AgentTool[] {
    return tools.map((tool) =>
      WATCHED.has(tool.name)
        ? {
            ...tool,
            run: (args: Record<string, unknown>, context: RunContext) => {
              const calls = this.#calls.get(context.conversationId) ?? [];
              calls.push({ tool: tool.name, args: JSON.stringify(args).slice(0, CALL_LIMIT) });
              this.#calls.set(context.conversationId, calls.slice(-MAX_CALLS));
              return tool.run(args, context);
            },
          }
        : tool,
    );
  }

  /** Nach einer fertigen Antwort: prüft, was der Agent seit der letzten Prüfung getan hat. */
  async review(conversationId: string): Promise<void> {
    const calls = this.#calls.get(conversationId);
    this.#calls.delete(conversationId);
    if (!calls || this.#closed.signal.aborted) return;
    const { store, provider, jobs } = this.#options;
    const asked = Object.values(store.objects)
      .filter((o): o is Message => o.kind === 'message')
      .filter((m) => m.data.conversationId === conversationId && m.data.role === 'user')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .at(-1)?.data.text;
    const listed = calls.map((call) => `${call.tool} ${call.args}`).join('\n');
    const job = jobs.watcherStarted(conversationId, 'sync', listed);

    const notes: string[] = [];
    const noteTool = defineTool({
      name: 'note_deviation',
      description: 'Records one deviation from the intended Jarv-OS ways for the agent.',
      input: { note: z.string().min(1).max(500) },
      run: ({ note }) => {
        notes.push(note);
        return 'Noted.';
      },
    });
    let failed = false;
    try {
      for await (const output of provider.run({
        prompt: [
          asked ? `The person last wrote:\n${asked.slice(0, 1000)}` : '',
          `Workspace calls of the run:\n${listed}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        systemPrompt: SYSTEM_PROMPT,
        sessionId: null,
        tools: [noteTool],
        context: {
          person: null,
          conversationId,
          signal: this.#closed.signal,
          attach: () => undefined,
          offerChoices: () => undefined,
          gesture: () => undefined,
        },
        signal: this.#closed.signal,
        model: 'fast',
        standalone: true,
      })) {
        if (output.type === 'error') {
          console.error(
            `Synchronitäts-Wächter fehlgeschlagen (${output.reason}): ${output.detail}`,
          );
          failed = true;
          break;
        }
      }
    } catch (error) {
      console.error('Synchronitäts-Wächter abgebrochen', error);
      failed = true;
    }
    if (notes.length > 0) {
      const pending = [...(this.#notes.get(conversationId) ?? []), ...notes];
      this.#notes.set(conversationId, pending.slice(-MAX_NOTES));
    }
    jobs.watcherEnded(
      job,
      failed ? 'failed' : 'done',
      notes.length > 0 ? notes.join('\n') : 'All on the intended ways.',
    );
  }

  /** Die Hinweise für den nächsten Lauf im Gespräch; danach sind sie abgeholt. */
  takeNotes(conversationId: string): string[] {
    const notes = this.#notes.get(conversationId) ?? [];
    this.#notes.delete(conversationId);
    return notes;
  }

  close(): void {
    this.#closed.abort();
  }
}

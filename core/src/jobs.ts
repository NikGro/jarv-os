import {
  JOB_OUTPUT_LIMIT,
  type JarvObject,
  type JobState,
  type ObjectData,
  type WatcherKind,
} from '@jarvos/schema';
import type { Journal } from './journal.js';
import type { Store } from './store.js';
import type { OpenWatch } from './watchers.js';
import { redact } from './workspace.js';

/** Titel der Wächter-Jobs; in der Oberfläche steht der übersetzte Name. */
const WATCHER_TITLES: Record<WatcherKind, string> = {
  learning: 'Learning watcher',
  sync: 'Sync watcher',
  heartbeat: 'Heartbeat',
  event: 'Event watcher',
};

/** So viele Zeilen eines Prozesses behält der Core; der Agent bekommt sie am Ende. */
export const TAIL_LINES = 40;
/** So oft schreibt ein laufender Prozess seine letzten Zeilen höchstens fort. */
export const OUTPUT_INTERVAL_MS = 2_000;
/** So lange bleiben beendete Jobs sichtbar. */
export const KEEP_ENDED_MS = 24 * 60 * 60_000;

type Job = JarvObject<'job'>;

interface Process {
  stop: () => void;
  lines: string[];
  timer: ReturnType<typeof setTimeout> | undefined;
}

export interface JobsOptions {
  store: Store;
  /** Startet einen Befehl im Arbeitsplatz; ohne Arbeitsplatz `null`. */
  open: OpenWatch | null;
  /** Hält fest, was beendete Jobs getan haben. */
  journal?: Journal;
  now?: () => Date;
}

/**
 * Führt Buch über Arbeit neben dem Gespräch. Subagenten meldet der Lauf, der sie startet;
 * endet er, endet auch, was von ihm noch läuft. Hintergrundprozesse startet der Core selbst
 * im Arbeitsplatz. Sie halten ihre letzten Zeilen fest und wecken den Agenten, wenn sie
 * fertig sind. Was vor einem Neustart lief, gilt als gestoppt; Beendetes verschwindet nach
 * einem Tag und steht dann nur noch im Journal.
 */
export class Jobs {
  readonly #store: Store;
  readonly #open: OpenWatch | null;
  readonly #journal: Journal | undefined;
  readonly #now: () => Date;
  readonly #processes = new Map<string, Process>();
  /** Kennung eines Subagenten beim Anbieter → Job. */
  readonly #agents = new Map<string, string>();
  readonly #unsubscribe: () => void;

  constructor({ store, open, journal, now = () => new Date() }: JobsOptions) {
    this.#store = store;
    this.#open = open;
    this.#journal = journal;
    this.#now = now;
    for (const job of this.#jobs()) {
      if (job.data.state === 'running') this.#end(job.id, 'stopped');
    }
    this.#prune();
    // Mit seinem Gespräch verschwindet ein Job; sein Prozess endet dann auch.
    this.#unsubscribe = store.subscribe(({ event }) => {
      if (event.type !== 'object.deleted') return;
      for (const [id, process] of [...this.#processes]) {
        if (store.get(id)) continue;
        this.#forget(id);
        process.stop();
      }
    });
  }

  agentStarted(conversationId: string, agentId: string, title: string, prompt: string): void {
    const id = this.#create({
      conversationId,
      type: 'agent',
      title: title.trim().slice(0, 200) || 'Subagent',
      detail: prompt.slice(0, 4000),
    });
    this.#agents.set(agentId, id);
  }

  agentProgress(agentId: string, text: string): void {
    const id = this.#agents.get(agentId);
    if (id) this.#update(id, { output: text.slice(0, JOB_OUTPUT_LIMIT) });
  }

  agentEnded(agentId: string, state: Exclude<JobState, 'running'>, summary: string): void {
    const id = this.#agents.get(agentId);
    if (!id) return;
    this.#agents.delete(agentId);
    this.#end(id, state, summary);
  }

  /** Ein Lauf ist vorbei: Seine Subagenten, die noch laufen, sind gestoppt. */
  runEnded(agentIds: Iterable<string>): void {
    for (const agentId of agentIds) {
      if (this.#agents.has(agentId)) this.agentEnded(agentId, 'stopped', '');
    }
  }

  /** Ein Wächter beginnt, auf ein Gespräch zu schauen; `watcherEnded` meldet das Ergebnis. */
  watcherStarted(conversationId: string, watcher: WatcherKind, detail: string): string {
    this.#prune();
    return this.#create({
      conversationId,
      type: 'watcher',
      watcher,
      title: WATCHER_TITLES[watcher],
      detail: detail.slice(0, 4000),
    });
  }

  /** Mit `quiet` kommt ein Durchgang, der nichts bewirkt hat, nicht ins Journal. */
  watcherEnded(
    id: string,
    state: Exclude<JobState, 'running'>,
    output: string,
    { quiet = false }: { quiet?: boolean } = {},
  ): void {
    this.#end(id, state, output, quiet && state === 'done');
  }

  /**
   * Startet einen Befehl im Hintergrund. Endet er, weckt er den Agenten im Gespräch.
   * `secrets` kommen als Umgebungsvariablen dazu; in der Ausgabe steht statt ihres Werts
   * ihr Name.
   */
  startProcess(
    conversationId: string,
    title: string,
    command: string,
    secrets: Record<string, string> = {},
  ): Job {
    if (!this.#open) throw new Error('Kein Arbeitsplatz eingerichtet.');
    this.#prune();
    const id = this.#create({ conversationId, type: 'process', title, detail: command });
    const process: Process = { stop: () => undefined, lines: [], timer: undefined };
    this.#processes.set(id, process);
    process.stop = this.#open(
      { command, pattern: '', ignoreCase: false, env: secrets },
      {
        line: (text) => {
          process.lines.push(redact(text, secrets));
          if (process.lines.length > TAIL_LINES) process.lines.shift();
          process.timer ??= setTimeout(() => {
            process.timer = undefined;
            this.#update(id, { output: tail(process.lines) });
          }, OUTPUT_INTERVAL_MS);
        },
        exit: (code, error) => {
          if (this.#processes.get(id) !== process) return;
          this.#forget(id);
          const reason = code === null ? redact(error, secrets) : `Exit code ${String(code)}.`;
          const output = tail(process.lines) || reason;
          this.#end(id, code === 0 ? 'done' : 'failed', output);
          this.#wake(id, reason, output);
        },
      },
    );
    return this.#store.get(id) as Job;
  }

  /** Beendet einen Hintergrundprozess; er weckt dann niemanden mehr. */
  stop(id: string): void {
    const job = this.#store.get(id) as Job | undefined;
    if (job?.kind !== 'job' || job.data.state !== 'running') return;
    if (job.data.type !== 'process') throw new Error('Subagenten enden mit ihrem Lauf.');
    const process = this.#processes.get(id);
    this.#forget(id);
    process?.stop();
    this.#end(id, 'stopped', process ? tail(process.lines) : undefined);
  }

  /** Beendet alle Prozesse, etwa wenn der Core herunterfährt. */
  close(): void {
    this.#unsubscribe();
    for (const id of [...this.#processes.keys()]) this.stop(id);
  }

  /** Meldet dem Agenten im Gespräch des Jobs, dass sein Prozess beendet ist. */
  #wake(id: string, reason: string, output: string): void {
    const job = this.#store.get(id) as Job | undefined;
    if (!job || !this.#store.get(job.data.conversationId)) return;
    this.#store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: {
          conversationId: job.data.conversationId,
          role: 'event',
          text: `Your background process ended. ${reason}\nCommand: ${job.data.detail}`,
          event: { source: 'process', title: job.data.title, sourceId: id, payload: output },
        },
      },
      'system',
    );
  }

  #forget(id: string): void {
    clearTimeout(this.#processes.get(id)?.timer);
    this.#processes.delete(id);
  }

  #jobs(): Job[] {
    return Object.values(this.#store.objects).filter((o): o is Job => o.kind === 'job');
  }

  #prune(): void {
    const limit = this.#now().getTime() - KEEP_ENDED_MS;
    for (const job of this.#jobs()) {
      if (job.data.endedAt && Date.parse(job.data.endedAt) < limit) {
        this.#store.dispatch({ type: 'object.delete', id: job.id }, 'system');
      }
    }
  }

  #create(
    data: Pick<ObjectData<'job'>, 'conversationId' | 'type' | 'title' | 'detail'> &
      Partial<Pick<ObjectData<'job'>, 'watcher'>>,
  ): string {
    return this.#store.dispatch({ type: 'object.create', kind: 'job', data }, 'system').id;
  }

  #end(id: string, state: Exclude<JobState, 'running'>, output?: string, quiet = false): void {
    this.#update(id, {
      state,
      endedAt: this.#now().toISOString(),
      ...(output ? { output: output.slice(-JOB_OUTPUT_LIMIT) } : {}),
    });
    const job = this.#store.get(id) as Job | undefined;
    if (!job || quiet) return;
    const { conversationId, type, watcher, title, detail } = job.data;
    const kind = type === 'watcher' ? watcher : type;
    if (!kind) return;
    const conversation = this.#store.get(conversationId) as JarvObject<'conversation'> | undefined;
    this.#journal?.add({
      kind,
      state,
      channel: conversation?.data.channel ?? null,
      conversationId,
      subject: type === 'watcher' ? '' : title,
      summary: job.data.output,
      detail,
    });
  }

  #update(id: string, changes: Partial<ObjectData<'job'>>): void {
    if (this.#store.get(id)) this.#store.dispatch({ type: 'object.update', id, changes }, 'system');
  }
}

function tail(lines: readonly string[]): string {
  return lines.join('\n').slice(-JOB_OUTPUT_LIMIT);
}

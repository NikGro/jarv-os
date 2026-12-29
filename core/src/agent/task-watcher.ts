import { TASK_REVIEW, TASK_WORK } from './initiative.js';
import { TaskEvidence } from './task-evidence.js';
import { join } from 'node:path';
import { z } from 'zod';
import type { JarvObject } from '@jarvos/schema';
import type { Store } from '../store.js';
import type { Jobs } from '../jobs.js';
import { readJson, writeJson } from '../sealed.js';
import {
  backgroundContext,
  runInBackground,
  type AgentProvider,
  type AgentTool,
} from './provider.js';

type Task = JarvObject<'task'>;
type Step = {
  attempt: number;
  summary: string;
  nextCheck?: string;
  matchedQuotes: number;
  verifiedFiles: number;
  fingerprints: string[];
};
type State = {
  history?: Step[];
  runs: number;
  stalls: number;
  updated: number;
  pending: boolean;
  suffix?: string;
};
interface Options {
  store: Store;
  jobs: Jobs;
  provider: AgentProvider;
  tools: AgentTool[];
  dir: string;
  chat: () => string;
  busy: () => boolean;
  reserve: () => Promise<boolean>;
  rules: () => string;
  resources?: () => { memory: string; skills: string };
  notify: (id: string) => void;
  readFile?: (path: string) => Promise<string | undefined>;
}
const verdict = z.object({
  result: z.enum(['done', 'progress', 'stalled', 'blocked']),
  requires: z.enum(['input', 'permission']).nullish(),
  missing: z.enum(['lookup', 'decision']).nullish(),
  nextCheck: z.string().trim().max(400).nullish(),
  summary: z.string().trim().min(1).max(900),
});
const marker = '\n\n[Jarv-OS · Stand]\n';

// Replace only our own, unchanged progress on the exact revision we wrote.
function description(t: Task, state?: State) {
  const { notes } = t.data;
  return state?.updated === t.rev && state.suffix && notes.endsWith(state.suffix)
    ? notes.slice(0, -state.suffix.length)
    : notes;
}

/** One step per tick. Reserve a run before tools start so a crash cannot replay it. */
export class TaskWatcher {
  readonly #path: string;
  readonly #states: Record<string, State>;
  #busy = false;
  #timer?: ReturnType<typeof setInterval>;
  #active?: AbortController;
  #closed = false;
  constructor(private readonly o: Options) {
    this.#path = join(o.dir, 'task-runs.json');
    this.#states = readJson(this.#path, {});
  }
  start() {
    this.#timer = setInterval(() => {
      void this.tick().catch((e: unknown) => {
        console.error('Aufgaben-Wächter', e);
      });
    }, 60_000);
  }
  close() {
    this.#closed = true;
    clearInterval(this.#timer);
    this.#active?.abort();
  }
  private stopped() {
    return this.#closed;
  }
  async tick() {
    const o = this.o;
    if (this.#busy || this.#closed || o.busy()) return;
    this.#busy = true;
    try {
      const tasks = o.store
        .byKind('task')
        .filter((t) => t.data.status === 'open')
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
      const ids = new Set(tasks.map((t) => t.id));
      for (const id of Object.keys(this.#states))
        if (!ids.has(id)) Reflect.deleteProperty(this.#states, id);
      if (!tasks.length) return;
      const reserve = await o.reserve();
      if (this.stopped() || o.busy()) return;
      for (const t of tasks) {
        if (o.store.get(t.id)?.rev !== t.rev) continue;
        const state = this.#states[t.id]?.updated === t.rev ? this.#states[t.id] : undefined;
        const chat = o.chat();
        if (!reserve || state?.pending || description(t, state).length > 3950) {
          this.#finish(
            t,
            chat,
            'paused',
            !reserve
              ? 'Kontingent für den Chat reserviert.'
              : state?.pending
                ? 'Der letzte Schritt wurde unterbrochen. Bitte das Ergebnis vor dem Fortsetzen prüfen.'
                : 'Bitte kürze die Aufgabenbeschreibung, damit Platz für den Fortschritt bleibt.',
          );
          continue;
        }
        await this.#step(t, chat, state ?? { runs: 0, stalls: 0, updated: t.rev, pending: false });
        break;
      }
    } finally {
      this.#busy = false;
    }
  }
  async #step(t: Task, conversationId: string, state: State) {
    const { store, provider, rules, jobs, tools } = this.o;
    const dialogue = store.taskDialogue(t, conversationId);
    state.runs++;
    state.pending = true;
    this.#states[t.id] = state;
    writeJson(this.#path, this.#states);
    const job = jobs.watcherStarted(conversationId, 'tasks', t.data.title);
    const controller = new AbortController();
    this.#active = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(300000)]);
    let reviewing = false;
    const off = store.subscribe(({ event }) => {
      if (
        !reviewing &&
        event.type === 'object.created' &&
        event.object.kind === 'message' &&
        (event.object as JarvObject<'message'>).data.role === 'user'
      )
        controller.abort();
      if ((event.type === 'object.deleted' ? event.id : event.object.id) === t.id)
        controller.abort();
    });
    const context = {
      ...backgroundContext(conversationId, signal),
      attach: (id: string) => {
        if (store.get(id)?.kind !== 'approval') return;
        const message = store.dispatch(
          {
            type: 'object.create',
            kind: 'message',
            data: { conversationId, role: 'agent', text: t.data.title, attachments: [id] },
          },
          'system',
        );
        this.o.notify(message.id);
      },
    };
    const history = state.history ?? [];
    const evidence = new TaskEvidence(history.flatMap((step) => step.fingerprints));
    const previousSteps = history.map(
      ({ attempt, summary, nextCheck, matchedQuotes, verifiedFiles }) => ({
        attempt,
        summary,
        nextCheck,
        matchedQuotes,
        verifiedFiles,
      }),
    );

    const workerTools = tools
      .filter(
        (tool) =>
          !/(task|object|trigger|schedule|webhook|watcher|decision|rule|background|project|install_subscription)/.test(
            tool.name,
          ),
      )
      .map((tool) => evidence.track(tool));
    const run = async (
      judge: boolean,
      report = '',
      observations?: Awaited<ReturnType<TaskEvidence['verify']>>,
    ) => {
      const text = await runInBackground(provider, {
        purpose: 'tasks',
        context,
        signal,
        model: !judge ? 'worker' : state.stalls || evidence.unchanged ? 'main' : 'fast',
        tools: judge ? [] : workerTools,
        systemPrompt: judge ? TASK_REVIEW : TASK_WORK,
        prompt: JSON.stringify({
          ...(!judge && { resources: this.o.resources?.() }),
          previousSteps,
          ...(judge && {
            unchangedResults: evidence.unchanged,
            availableToWorker: workerTools.map((tool) => tool.name),
          }),
          attempt: state.runs,
          stalls: state.stalls,
          recovery: state.stalls
            ? 'Previous method stalled. Look up missing context and switch to a different source of evidence now. Do not repeat the same failed step.'
            : undefined,
          dialogue,
          decisions: rules(),
          title: t.data.title,
          notes: history.length ? description(t, state) : t.data.notes,
          report,
          observations,
        }),
      });
      // Preserve the final evidence after a long series of intermediate updates.
      if (text) return judge ? text.slice(0, 12000) : text.slice(-12000);
      throw new Error('Kein Ergebnis');
    };
    let status: Task['data']['status'] = 'paused';
    let summary =
      'Schritt oder Prüfung fehlgeschlagen. Bitte vor dem Fortsetzen den letzten Stand prüfen.';
    let failed = true;
    try {
      const report = await run(false);
      signal.throwIfAborted();
      // Finish the tool-free assessment even if the chat wakes up. Task edits still cancel it.
      reviewing = true;
      const observations = await evidence.verify(
        this.o.readFile ?? (() => Promise.resolve(undefined)),
        signal,
        report,
      );
      signal.throwIfAborted();
      // A broken review is safe to repeat. The worker may already have acted.
      const review = async () => {
        const raw = await run(true, report, observations);
        const json = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? raw;
        return verdict.parse(JSON.parse(json));
      };
      const v = await review().catch(() => {
        signal.throwIfAborted();
        return review();
      });
      signal.throwIfAborted();
      if (v.result === 'blocked' && !v.requires) v.result = 'stalled';
      if (v.result === 'done' && observations.quotes.some((q) => !q.inStdout)) {
        v.result = 'blocked';
        v.summary =
          'Ein zitierter Befund ließ sich in der erfolgreichen Ausgabe nicht bestätigen. Zustand unabhängig lesend prüfen, keine Aktion wiederholen.';
      }
      // A fresh worker asking for access details without consulting any available
      // source gets one explicit discovery step. Never defer a permission request.
      if (
        v.result === 'blocked' &&
        v.requires === 'input' &&
        v.missing === 'lookup' &&
        !state.stalls &&
        !evidence.mayHaveActed &&
        tools.some((tool) => tool.name === 'list_vault' || tool.name === 'search_history') &&
        !observations.tools.some((name) => name === 'list_vault' || name === 'search_history')
      ) {
        v.result = 'stalled';
        v.summary =
          'Vor Rückfrage passende Hinweise in Verlauf, Skills und Tresor-Metadaten prüfen. ' +
          v.summary.slice(0, 800);
      }
      if (observations.writes !== observations.verified && v.result === 'done') {
        v.result = 'blocked';
        v.summary =
          'Dateiänderungen konnten nicht bestätigt werden. Bitte vor dem Fortsetzen prüfen.';
      }
      const matchedQuotes = observations.quotes.filter((q) => q.inStdout).length;
      // A new paraphrase of an old result does not renew the progress budget.
      if (
        v.result === 'progress' &&
        (evidence.unchanged ||
          !observations.tools.length ||
          observations.quotes.some((q) => !q.inStdout))
      ) {
        v.result = 'stalled';
      }
      const step: Step = {
        attempt: state.runs,
        summary: v.summary,
        ...(v.nextCheck && { nextCheck: v.nextCheck }),
        matchedQuotes,
        verifiedFiles: observations.verified,
        fingerprints: evidence.fingerprints,
      };
      state.history = [...history, step].slice(-4);
      state.stalls = v.result === 'stalled' ? state.stalls + 1 : 0;
      status =
        v.result === 'done'
          ? 'closed'
          : v.result === 'blocked' || state.stalls >= 3 || state.runs >= 25
            ? 'paused'
            : 'open';
      summary = v.summary;
      if (status === 'paused' && v.result !== 'blocked')
        summary +=
          state.stalls >= 3 ? ' · Dreimal kein Fortschritt.' : ' · 25 Durchläufe erreicht.';
      failed = false;
    } catch {
      if (!evidence.mayHaveActed && !this.#closed) {
        // A new chat message preempts the worker. Only reads can be resumed safely.
        const interrupted = controller.signal.aborted;
        if (!interrupted) state.stalls++;
        if (state.stalls < 3 && state.runs < 25) {
          status = 'open';
          summary =
            state.suffix?.slice(marker.length) ||
            (interrupted
              ? 'Für den Chat unterbrochen. In diesem Schritt noch keine Aktion ausgeführt.'
              : 'Auswertung fehlgeschlagen. In diesem Schritt nur lesend gearbeitet. Beim nächsten Lauf erneut prüfen.');
        }
      }
    } finally {
      off();
      if (!this.#closed) {
        jobs.watcherEnded(job, failed ? 'failed' : 'done', summary);
        if (store.get(t.id)?.rev === t.rev) this.#finish(t, conversationId, status, summary);
      }
    }
  }
  #finish(t: Task, conversationId: string, status: Task['data']['status'], summary: string) {
    const { store, notify } = this.o;
    const state = this.#states[t.id];
    const base = description(t, state);
    const next = base + marker + summary;
    store.dispatch(
      {
        type: 'object.update',
        id: t.id,
        changes: { status, notes: next.length <= 5000 ? next : t.data.notes },
      },
      'system',
    );
    if (status === 'open' && state) {
      state.suffix = marker + summary;
      state.pending = false;
      state.updated = store.get(t.id)?.rev ?? 0;
    } else Reflect.deleteProperty(this.#states, t.id);
    writeJson(this.#path, this.#states);
    if (status !== 'open') {
      const id = store.dispatch(
        {
          type: 'object.create',
          kind: 'message',
          data: {
            conversationId,
            role: 'agent',
            text:
              t.data.title +
              (status === 'closed' ? ' · Erledigt' : ' · Pausiert') +
              '\n\n' +
              summary,
          },
        },
        'system',
      ).id;
      notify(id);
    }
  }
}

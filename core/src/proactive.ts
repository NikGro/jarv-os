import { createHash, timingSafeEqual } from 'node:crypto';
import {
  createId,
  PAYLOAD_LIMIT,
  type EventSource,
  type JarvObject,
  type ObjectData,
} from '@jarvos/schema';
import { DeferredTriggers } from './deferred-triggers.js';
import type { Jobs } from './jobs.js';
import { idleProjects } from './projects.js';
import { findSettings } from './settings.js';
import type { Store } from './store.js';
import type { OpenWatch } from './watchers.js';
import { isTimeZone, nextRun, systemTimeZone } from './time.js';

/** Wie oft der Core nach fälligen Zeitplänen schaut. */
const TICK_MS = 20_000;
/** Ein kurz verpasster Lauf (Core war aus) wird nachgeholt, ein länger verpasster übersprungen. */
const CATCH_UP_MS = 60 * 60_000;
/** Mindestabstand zwischen zwei Aufrufen desselben Webhooks. */
const WEBHOOK_COOLDOWN_MS = 60_000;
const SCHEDULE_BATCH_MS = 60_000;
const TRUNCATED = '\n… [payload truncated]';
/** So viele Abläufe desselben Auslösers laufen höchstens gleichzeitig. */
export const MAX_RUNS = 3;
/** So lange darf ein Ablauf laufen, Wartezeiten eingeschlossen. */
export const RUN_LIMIT_MS = 24 * 60 * 60_000;

type Schedule = JarvObject<'schedule'>;
type Trigger = Schedule | JarvObject<'webhook'> | JarvObject<'watcher'>;

export type WebhookResult = 'ok' | 'not_found' | 'disabled';
type Webhook = JarvObject<'webhook'>;

export interface ProactiveOptions {
  store: Store;
  /** Hier erscheint jeder Herzschlag, der den Agenten weckt, als Durchgang eines Wächters. */
  jobs: Jobs;
  /** Ob der Agent gerade arbeiten kann (Claude verbunden). Sonst schweigt der Herzschlag. */
  ready: () => boolean;
  limited?: () => boolean;
  dir?: string;
  /**
   * Der Hauptchat, in dem ein Ereignis für diese Person ankommt; `null` (nichts gehört
   * jemandem) heißt die erste Person. Ohne Konto gibt es keinen und das Ereignis entfällt.
   */
  mainConversation: (owner: string | null) => string | null;
  /** Startet den Ablauf eines Auslösers im Arbeitsplatz; `null` ohne Arbeitsplatz. */
  open: OpenWatch | null;
  /** Gibt Neues aus dem Ablauf (`jarvos-event`) an den Ereignis-Wächter der Person. */
  report: (owner: string | null, source: string, data: string) => void;
  recordFailure?: (title: string, reason: string) => void;
  now?: () => Date;
}

/**
 * Proaktivität: Der Herzschlag und die Auslöser (Zeit, Webhook, Skript) wecken den Agenten im
 * Chat der Person, der sie gehören. Schlägt ein Auslöser an, startet sein Ablauf, ein freies
 * Skript im Arbeitsplatz; erst wenn es `jarvos-prompt` aufruft, legt der Core im Chat eine
 * Ereignis-Nachricht an. Mit `jarvos-event` gibt es Neues stattdessen dem Ereignis-Wächter. Der Chat-Dienst beantwortet sie wie eine Nachricht der Person, mit
 * dem aktuellen Kontext.
 */
export class Proactive {
  readonly #recordFailure: (title: string, reason: string) => void;
  readonly #store: Store;
  readonly #jobs: Jobs;
  readonly #ready: () => boolean;
  readonly #limited: () => boolean;
  readonly #deferred: DeferredTriggers;
  readonly #mainConversation: (owner: string | null) => string | null;
  readonly #open: OpenWatch | null;
  readonly #report: ProactiveOptions['report'];
  readonly #now: () => Date;
  /** Wofür `nextRunAt` zuletzt berechnet wurde, je Zeitplan. */
  readonly #planned = new Map<string, string>();
  readonly #webhooks = new Map<string, { payload: string; truncated: boolean }>();
  /** Laufende Abläufe je Auslöser, jeweils mit der Funktion, die ihn beendet. */
  readonly #runs = new Map<string, Set<() => void>>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #unsubscribe: (() => void) | undefined;

  constructor({
    store,
    jobs,
    ready,
    limited = () => false,
    dir,
    mainConversation,
    open,
    report,
    recordFailure = (title, reason) => {
      console.warn(title, reason);
    },
    now = () => new Date(),
  }: ProactiveOptions) {
    this.#store = store;
    this.#recordFailure = recordFailure;
    this.#jobs = jobs;
    this.#ready = ready;
    this.#limited = limited;
    this.#deferred = new DeferredTriggers(dir);
    this.#mainConversation = mainConversation;
    this.#open = open;
    this.#report = report;
    this.#now = now;
  }

  start(): void {
    if (this.#timer) return;
    for (const s of this.#schedules()) {
      if (s.data.repeat.type === 'once' && s.data.lastRunAt && !s.data.nextRunAt && s.data.enabled)
        this.#finishOnce(s, 'Durch Neustart unterbrochen. Nicht erneut ausgeführt.');
    }
    this.tick();
    this.#planAll();
    this.#unsubscribe = this.#store.subscribe(({ event }) => {
      if (event.type === 'object.deleted') {
        this.#planned.delete(event.id);
        this.#webhooks.delete(event.id);
        this.#halt(event.id);
        return;
      }
      if (
        event.object.kind === 'task' &&
        (event.object as JarvObject<'task'>).data.status === 'closed'
      ) {
        const taskId = event.object.id;
        queueMicrotask(() => {
          for (const schedule of this.#schedules()) {
            if (schedule.data.taskId === taskId) this.#discardClosedTaskSchedule(schedule);
          }
        });
      }
      const { kind } = event.object;
      if (kind === 'webhook' && !(event.object as Webhook).data.enabled)
        this.#webhooks.delete(event.object.id);
      // Ein ausgeschalteter Auslöser beendet auch seine laufenden Abläufe.
      if (isTrigger(event.object) && !event.object.data.enabled) this.#halt(event.object.id);
      // Erst nach dem laufenden Event planen, damit die Clients die Änderungen in Reihenfolge sehen.
      if (kind === 'schedule' || kind === 'settings') {
        queueMicrotask(() => {
          this.#planAll();
        });
      }
    });
    this.#timer = setInterval(() => {
      this.tick();
    }, TICK_MS);
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#planned.clear();
    this.#webhooks.clear();
    this.#unsubscribe?.();
    for (const id of [...this.#runs.keys()]) this.#halt(id);
  }

  /** Die Zeitzone von Jarv-OS: aus den Einstellungen, sonst die des Systems. */
  timeZone(): string {
    const zone = findSettings(this.#store)?.data.timezone;
    return zone && isTimeZone(zone) ? zone : systemTimeZone();
  }

  /** Führt fällige Zeitpläne aus und schlägt, wenn es Zeit ist. */
  tick(): void {
    const now = this.#now();
    this.#drainDeferred(now.getTime());
    for (const schedule of this.#schedules()) {
      if (this.#discardClosedTaskSchedule(schedule)) continue;
      const { enabled, nextRunAt } = schedule.data;
      if (!enabled || !nextRunAt || Date.parse(nextRunAt) > now.getTime()) continue;
      if (now.getTime() - Date.parse(nextRunAt) > CATCH_UP_MS) {
        if (schedule.data.repeat.type === 'once')
          this.#finishOnce(schedule, 'Zeitpunkt um mehr als eine Stunde verpasst.');
        else this.#plan(schedule, true);
        continue;
      }
      this.#run(schedule, now, true);
    }
    for (const id of this.#webhooks.keys()) {
      const hook = this.#store.get(id) as Webhook | undefined;
      if (hook?.kind !== 'webhook' || !hook.data.enabled) this.#webhooks.delete(id);
      else if (this.#webhookDue(hook, now)) this.#flushWebhook(id, now);
    }
    this.#heartbeat(now);
  }

  #drainDeferred(now: number): void {
    if (!this.#ready() || this.#limited()) return;
    try {
      this.#deferred.drain((batch, payload) => {
        if (this.#store.get(batch.conversationId)?.kind !== 'conversation') return;
        if (batch.single) {
          const { title, text, id, payload: details } = batch.single;
          this.#postEvent(batch.conversationId, 'schedule', title, text, id, details, batch.id);
          return;
        }
        this.#postEvent(
          batch.conversationId,
          'schedule',
          batch.readyAt === undefined ? 'Auslöser' : 'Zeit-Auslöser',
          batch.readyAt === undefined
            ? `${String(batch.count)} queued trigger requests became ready after the usage limit. Review the attached requests in order.`
            : `${String(batch.count)} scheduled requests arrived within one minute. Review the attached requests in order.`,
          null,
          payload,
          batch.id,
        );
      }, now);
    } catch (error) {
      console.error('Vorgemerkte Auslöser werden erneut zugestellt', error);
    }
  }

  /** Akzeptiert Aufrufe mit gültigem Schlüssel und bündelt sie bis zum nächsten Lauf. */
  webhook(id: string, key: string, payload: string): WebhookResult {
    const hook = this.#store.get(id) as Webhook | undefined;
    if (hook?.kind !== 'webhook' || !sameSecret(key, hook.data.key)) return 'not_found';
    if (!hook.data.enabled) return 'disabled';
    const now = this.#now();
    const previous = this.#webhooks.get(id);
    const body = payload.trim();
    const combined = [previous?.payload, body].filter(Boolean).join('\n\n');
    this.#webhooks.set(id, {
      payload: combined.slice(0, PAYLOAD_LIMIT),
      truncated: previous?.truncated === true || combined.length > PAYLOAD_LIMIT,
    });
    if (this.#webhookDue(hook, now)) this.#flushWebhook(id, now);
    return 'ok';
  }

  #webhookDue(hook: Webhook, now: Date): boolean {
    const last = hook.data.lastCalledAt;
    return last === null || now.getTime() - Date.parse(last) >= WEBHOOK_COOLDOWN_MS;
  }

  #flushWebhook(id: string, now: Date): void {
    const batch = this.#webhooks.get(id);
    if (!batch) return;
    this.#update(id, { lastCalledAt: now.toISOString() });
    this.#webhooks.delete(id);
    const payload = batch.truncated
      ? batch.payload.slice(0, PAYLOAD_LIMIT - TRUNCATED.length) + TRUNCATED
      : batch.payload;
    this.#fire(id, payload || null);
  }

  rotateWebhook(id: string): void {
    this.#update(id, { key: createId() });
    this.#webhooks.delete(id);
  }

  runNow(id: string): boolean {
    const trigger = this.#store.get(id);
    if (
      !trigger ||
      !isTrigger(trigger) ||
      !trigger.data.enabled ||
      !this.#open ||
      this.#runs.has(id)
    )
      return false;
    const now = this.#now();
    if (trigger.kind === 'schedule') this.#run(trigger, now);
    else if (trigger.kind === 'webhook') {
      if (!this.#webhookDue(trigger, now)) return false;
      if (!this.#webhooks.has(trigger.id))
        this.#webhooks.set(trigger.id, { payload: '', truncated: false });
      this.#flushWebhook(trigger.id, now);
    } else this.watched(trigger.id, ['Jarv-OS test event']);
    return true;
  }

  /** Ein Skript-Auslöser hat Zeilen ausgegeben. */
  watched(id: string, lines: readonly string[], skipped = 0): void {
    const watcher = this.#store.get(id) as JarvObject<'watcher'> | undefined;
    if (watcher?.kind !== 'watcher' || !watcher.data.enabled || lines.length === 0) return;
    const more = skipped > 0 ? `\n… ${String(skipped)} more lines` : '';
    const joined = lines.join('\n');
    const suffix = joined.length + more.length > PAYLOAD_LIMIT ? TRUNCATED + more : more;
    const payload = (joined.slice(0, PAYLOAD_LIMIT - suffix.length) + suffix).trim();
    this.#update(id, { lastMatchAt: this.#now().toISOString() });
    this.#fire(id, payload);
  }

  #discardClosedTaskSchedule(schedule: Schedule): boolean {
    const { taskId } = schedule.data;
    if (!taskId) return false;
    const task = this.#store.get(taskId) as JarvObject<'task'> | undefined;
    if (task?.kind === 'task' && task.data.status !== 'closed') return false;
    this.#store.dispatch({ type: 'object.delete', id: schedule.id }, 'system');
    return true;
  }

  #schedules(): Schedule[] {
    return this.#store.byKind('schedule');
  }

  #planAll(): void {
    for (const schedule of this.#schedules()) this.#plan(schedule);
  }

  /** Berechnet `nextRunAt` neu, wenn sich etwas daran Beteiligtes geändert hat. */
  #plan(schedule: Schedule, force = false): void {
    const { repeat, enabled, lastRunAt } = schedule.data;
    const timeZone = this.timeZone();
    const key = JSON.stringify([repeat, enabled, lastRunAt, timeZone]);
    if (!force && this.#planned.get(schedule.id) === key && schedule.data.nextRunAt) return;
    this.#planned.set(schedule.id, key);
    const now = this.#now();
    let next: Date | null = null;
    if (enabled && repeat.type === 'interval') {
      // Abstände zählen ab der Erstellung, damit ein Neustart sie nicht verschiebt.
      next = nextSlot(new Date(schedule.createdAt), now, repeat.minutes);
    } else if (enabled) {
      next = nextRun(repeat, now, timeZone, lastRunAt ? new Date(lastRunAt) : null);
    }
    const nextRunAt = next?.toISOString() ?? null;
    if (nextRunAt !== schedule.data.nextRunAt) this.#update(schedule.id, { nextRunAt });
  }

  #finishOnce(trigger: Trigger, reason: string | null): boolean {
    if (
      trigger.kind !== 'schedule' ||
      trigger.data.repeat.type !== 'once' ||
      this.#store.get(trigger.id)?.rev !== trigger.rev
    )
      return false;
    if (reason) this.#recordFailure(trigger.data.title, reason);
    this.#store.dispatch({ type: 'object.delete', id: trigger.id }, 'system');
    return true;
  }

  #run(schedule: Schedule, now: Date, scheduled = false): void {
    const { repeat } = schedule.data;
    const next =
      repeat.type === 'interval'
        ? nextSlot(new Date(schedule.createdAt), now, repeat.minutes)
        : nextRun(repeat, now, this.timeZone(), now);
    const changes: Partial<ObjectData<'schedule'>> = {
      lastRunAt: now.toISOString(),
      nextRunAt: next?.toISOString() ?? null,
    };
    this.#planned.set(
      schedule.id,
      JSON.stringify([repeat, schedule.data.enabled, changes.lastRunAt, this.timeZone()]),
    );
    // Vor dem Start austragen, aber bis zur letzten Ausgabe aktiv lassen.
    if (this.#runs.has(schedule.id)) {
      const reason = 'Der vorherige Ablauf läuft noch. Dieser Zeitpunkt wurde übersprungen.';
      this.#recordFailure(schedule.data.title, reason);
      this.#update(schedule.id, { nextRunAt: changes.nextRunAt, runError: reason });
      return;
    }
    this.#update(schedule.id, changes);
    this.#fire(schedule.id, null, scheduled);
  }

  /**
   * Ein Auslöser hat angeschlagen: Sein Ablauf startet im Arbeitsplatz, mit dem Inhalt des
   * Ereignisses in `$JARVOS_PAYLOAD`. Jeder Aufruf von `jarvos-prompt` darin weckt den Agenten
   * mit dem Auftrag und den Daten (ohne eigene: dem Inhalt); jeder Aufruf von `jarvos-event` gibt
   * seine Daten dem Ereignis-Wächter. Was der Ablauf sonst ausgibt,
   * bleibt im Arbeitsplatz. Endet er mit Fehler, steht der Grund am Auslöser.
   */
  #fire(id: string, payload: string | null, scheduled = false): void {
    const trigger = this.#store.get(id) as Trigger | undefined;
    if (!trigger || !isTrigger(trigger)) return;
    if (!this.#open) {
      if (!this.#finishOnce(trigger, 'Kein Arbeitsplatz eingerichtet.'))
        this.#setRunError(id, 'Kein Arbeitsplatz eingerichtet.');
      return;
    }
    const runs = this.#runs.get(id) ?? new Set<() => void>();
    if (runs.size >= MAX_RUNS) {
      this.#setRunError(
        id,
        `Schon ${String(MAX_RUNS)} Abläufe liefen gleichzeitig; dieses Ereignis fiel weg.`,
      );
      return;
    }
    this.#runs.set(id, runs);

    let stop: () => void = () => undefined;
    const finish = () => {
      clearTimeout(timer);
      runs.delete(cancel);
      if (runs.size === 0 && this.#runs.get(id) === runs) this.#runs.delete(id);
    };
    const cancel = () => {
      finish();
      stop();
    };
    runs.add(cancel);
    const timer = setTimeout(() => {
      cancel();
      if (!this.#finishOnce(trigger, 'Nach 24 Stunden abgebrochen.'))
        this.#setRunError(id, 'Nach 24 Stunden abgebrochen.');
    }, RUN_LIMIT_MS);
    timer.unref();
    stop = this.#open(
      { command: trigger.data.run, env: { JARVOS_PAYLOAD: payload ?? '' }, prompts: true },
      {
        line: () => undefined,
        prompt: (text, data) => {
          const current = this.#store.get(id) as Trigger | undefined;
          if (!current || !isTrigger(current) || !current.data.enabled) return;
          const { owner, title } = current.data;
          const details = (data ?? payload)?.slice(0, PAYLOAD_LIMIT) ?? null;
          const limited = this.#limited();
          if (limited || scheduled) {
            const conversationId = this.#mainConversation(owner);
            if (conversationId)
              this.#deferred.enqueue(
                conversationId,
                JSON.stringify({ source: current.kind, title, text, payload: details }),
                !limited && scheduled
                  ? {
                      readyAt:
                        (Math.floor(this.#now().getTime() / SCHEDULE_BATCH_MS) + 1) *
                        SCHEDULE_BATCH_MS,
                      prompt: { id, title, text, payload: details },
                    }
                  : undefined,
              );
          } else {
            this.event(owner, current.kind, title, text, id, details);
          }
        },
        event: (data) => {
          const current = this.#store.get(id) as Trigger | undefined;
          if (!current || !isTrigger(current) || !current.data.enabled) return;
          this.#report(current.data.owner, current.data.title, data);
        },
        exit: (code, error) => {
          if (!runs.has(cancel)) return;
          finish();
          if (
            this.#finishOnce(
              trigger,
              code === 0
                ? null
                : code === null
                  ? 'Ablauf abgebrochen.'
                  : 'Exit-Code ' + String(code),
            )
          )
            return;
          const reason =
            code === 0
              ? null
              : error || (code === null ? 'Abgebrochen.' : `Exit-Code ${String(code)}.`);
          this.#setRunError(id, reason);
        },
      },
    );
  }

  /** Beendet die laufenden Abläufe eines Auslösers. */
  #halt(id: string): void {
    for (const cancel of [...(this.#runs.get(id) ?? [])]) cancel();
  }

  #setRunError(id: string, runError: string | null): void {
    const trigger = this.#store.get(id) as Trigger | undefined;
    if (!trigger || !isTrigger(trigger)) return;
    const error = runError?.slice(0, 1000) ?? null;
    if (trigger.data.runError !== error) this.#update(id, { runError: error });
  }

  /**
   * Der Herzschlag: Ohne Modell schaut der Core im eingestellten Abstand (Standard 30 Minuten)
   * auf die offene Arbeit jeder Person: ihre offenen Aufgaben und liegengebliebenen Projekte.
   * Nur wenn es welche gibt und sie sich seit dem letzten Wecken geändert hat, weckt er den
   * Agenten in ihrem Chat. Er arbeitet auch nachts.
   */
  #heartbeat(now: Date): void {
    const settings = findSettings(this.#store);
    if (!settings) return;
    const { intervalMinutes, lastRunAt, agendas: last } = settings.data.heartbeat;
    if (lastRunAt && now.getTime() - Date.parse(lastRunAt) < intervalMinutes * 60_000) return;

    const ready = this.#ready() && !this.#limited();
    const agendas: Record<string, string> = {};
    for (const [owner, lines] of this.#agendas(now)) {
      const agenda = fingerprint(lines);
      const known = last[owner] ?? '';
      // Ohne Claude bleibt der alte Stand, damit die Arbeit danach noch weckt.
      if (agenda !== known && ready) {
        const conversationId = this.event(
          owner === '' ? null : owner,
          'heartbeat',
          '',
          `Open work right now:\n${lines.join('\n')}\n\nContinue what you can do yourself now, except what the person's rules hold back. Remind the user only of what needs their attention, and suggest picking up a quiet project only if it looks unfinished.`,
          null,
        );
        if (conversationId) {
          const job = this.#jobs.watcherStarted(conversationId, 'heartbeat', lines.join('\n'));
          this.#jobs.watcherEnded(job, 'done', 'Open work changed: woke the main agent.');
        }
        agendas[owner] = agenda;
      } else {
        agendas[owner] = known;
      }
    }
    this.#update(settings.id, {
      heartbeat: { ...settings.data.heartbeat, lastRunAt: now.toISOString(), agendas },
    });
  }

  /**
   * Die offene Arbeit je Besitzer (`''`: niemand), als Zeilen für den Agenten: offene
   * Aufgaben und Projekte, in denen seit einer Weile niemand geschrieben hat.
   */
  #agendas(now: Date): Map<string, string[]> {
    const result = new Map<string, string[]>();
    const add = (owner: string | null, line: string) => {
      const key = owner ?? '';
      result.set(key, [...(result.get(key) ?? []), line]);
    };
    this.#store
      .byKind('task')
      .filter((t) => t.data.status === 'open')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .forEach((t) => {
        add(t.data.owner, `- "${t.data.title}" (task ${t.id})`);
      });
    const owners = new Set(this.#store.byKind('conversation').map((c) => c.data.owner));
    for (const owner of owners) {
      for (const project of idleProjects(this.#store, owner, now)) {
        add(
          owner,
          `- Project "${project.title}" (${project.id}) has been quiet since ${project.lastActivity.slice(0, 10)}`,
        );
      }
    }
    return result;
  }

  /**
   * Legt im Hauptchat der Person eine Ereignis-Nachricht an, die den Agenten weckt; gibt das
   * Gespräch zurück oder `null`, wenn es keinen Hauptchat gibt.
   */
  event(
    owner: string | null,
    source: EventSource,
    title: string,
    text: string,
    sourceId: string | null,
    payload: string | null = null,
    deliveryId?: string,
  ): string | null {
    const conversationId = this.#mainConversation(owner);
    if (!conversationId) return null;
    this.#postEvent(conversationId, source, title, text, sourceId, payload, deliveryId);
    return conversationId;
  }

  #postEvent(
    conversationId: string,
    source: EventSource,
    title: string,
    text: string,
    sourceId: string | null,
    payload: string | null,
    deliveryId?: string,
  ): void {
    const action = {
      type: 'object.create',
      kind: 'message',
      data: { conversationId, role: 'event', text, event: { source, title, sourceId, payload } },
    };
    if (deliveryId) this.#store.dispatch(action, 'system', { id: deliveryId, conversationId });
    else this.#store.dispatch(action, 'system');
  }

  #update(id: string, changes: Record<string, unknown>): void {
    if (this.#store.get(id)) this.#store.dispatch({ type: 'object.update', id, changes }, 'system');
  }
}

function isTrigger(object: JarvObject): object is Trigger {
  return object.kind === 'schedule' || object.kind === 'webhook' || object.kind === 'watcher';
}

/** Der erste Takt im Abstand `minutes` ab `start`, der nach `now` liegt. */
function nextSlot(start: Date, now: Date, minutes: number): Date {
  const step = minutes * 60_000;
  const steps = Math.max(1, Math.floor((now.getTime() - start.getTime()) / step) + 1);
  return new Date(start.getTime() + steps * step);
}

function fingerprint(lines: string[]): string {
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 32);
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

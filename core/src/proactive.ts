import { createHash, timingSafeEqual } from 'node:crypto';
import {
  effectiveSettings,
  PAYLOAD_LIMIT,
  type CommandResult,
  type EventSource,
  type JarvObject,
  type ObjectData,
} from '@jarvos/schema';
import type { Jobs } from './jobs.js';
import { idleProjects } from './projects.js';
import { findSettings } from './settings.js';
import type { Store } from './store.js';
import { isTimeZone, nextRun, systemTimeZone } from './time.js';

/** Wie oft der Core nach fälligen Zeitplänen schaut. */
const TICK_MS = 20_000;
/** Ein kurz verpasster Lauf (Core war aus) wird nachgeholt, ein länger verpasster übersprungen. */
const CATCH_UP_MS = 60 * 60_000;
/** Mindestabstand zwischen zwei Aufrufen desselben Webhooks. */
const WEBHOOK_COOLDOWN_MS = 10_000;
/** Wie lange das Filter-Skript eines Auslösers laufen darf. */
const SCRIPT_TIMEOUT_MS = 120_000;

type Schedule = JarvObject<'schedule'>;
type TriggerKind = 'schedule' | 'webhook' | 'watcher';
type Trigger = JarvObject<TriggerKind>;

export type WebhookResult = 'ok' | 'not_found' | 'disabled' | 'too_soon';

export interface ProactiveOptions {
  store: Store;
  /** Hier erscheint jeder Herzschlag, der den Agenten weckt, als Durchgang eines Wächters. */
  jobs: Jobs;
  /** Ob der Agent gerade arbeiten kann (Claude verbunden). Sonst schweigt der Herzschlag. */
  ready: () => boolean;
  /**
   * Der Hauptchat, in dem ein Ereignis für diese Person ankommt; `null` (nichts gehört
   * jemandem) heißt die erste Person. Ohne Konto gibt es keinen und das Ereignis entfällt.
   */
  mainConversation: (owner: string | null) => string | null;
  /**
   * Führt das Filter-Skript eines Auslösers im Arbeitsplatz aus, mit `env` als zusätzlichen
   * Umgebungsvariablen; `null` ohne Arbeitsplatz.
   */
  runScript:
    | ((script: string, timeoutMs: number, env: Record<string, string>) => Promise<CommandResult>)
    | null;
  now?: () => Date;
}

/**
 * Proaktivität: Herzschlag, Zeitpläne, Webhooks und Beobachter wecken den Agenten im Chat der
 * Person, der sie gehören. Zwischen Ereignis und Agent können bei jedem Auslöser ein
 * Filter-Skript und eine Verzögerung liegen (siehe `#fire`). Dafür legt der Core dort eine Ereignis-Nachricht an; der
 * Chat-Dienst beantwortet sie wie eine Nachricht der Person, mit dem aktuellen Kontext.
 */
export class Proactive {
  readonly #store: Store;
  readonly #jobs: Jobs;
  readonly #ready: () => boolean;
  readonly #mainConversation: (owner: string | null) => string | null;
  readonly #runScript: ProactiveOptions['runScript'];
  readonly #now: () => Date;
  /** Wofür `nextRunAt` zuletzt berechnet wurde, je Zeitplan. */
  readonly #planned = new Map<string, string>();
  readonly #lastWebhook = new Map<string, number>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #unsubscribe: (() => void) | undefined;

  constructor({
    store,
    jobs,
    ready,
    mainConversation,
    runScript,
    now = () => new Date(),
  }: ProactiveOptions) {
    this.#store = store;
    this.#jobs = jobs;
    this.#ready = ready;
    this.#mainConversation = mainConversation;
    this.#runScript = runScript;
    this.#now = now;
  }

  start(): void {
    this.tick();
    this.#planAll();
    this.#unsubscribe = this.#store.subscribe(({ event }) => {
      if (event.type === 'object.deleted') {
        this.#planned.delete(event.id);
        return;
      }
      const { kind } = event.object;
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
    this.#unsubscribe?.();
  }

  /** Die Zeitzone von Jarv-OS: aus den Einstellungen, sonst die des Systems. */
  timeZone(): string {
    const zone = findSettings(this.#store)?.data.timezone;
    return zone && isTimeZone(zone) ? zone : systemTimeZone();
  }

  /** Führt fällige Zeitpläne und verzögerte Weckungen aus und schlägt, wenn es Zeit ist. */
  tick(): void {
    const now = this.#now();
    for (const trigger of this.#triggers()) {
      const { pending, enabled } = trigger.data;
      if (!pending || Date.parse(pending.at) > now.getTime()) continue;
      this.#update(trigger.id, { pending: null });
      if (enabled) this.#wake(trigger, pending.payload);
    }
    for (const schedule of this.#schedules()) {
      const { enabled, nextRunAt } = schedule.data;
      if (!enabled || !nextRunAt || Date.parse(nextRunAt) > now.getTime()) continue;
      if (now.getTime() - Date.parse(nextRunAt) > CATCH_UP_MS) {
        this.#plan(schedule, true);
        continue;
      }
      this.#run(schedule, now);
    }
    this.#heartbeat(now);
  }

  /** Ein Aufruf von außen; prüft Schlüssel, Schalter und Mindestabstand. */
  webhook(id: string, key: string, payload: string): WebhookResult {
    const hook = this.#store.get(id) as JarvObject<'webhook'> | undefined;
    if (hook?.kind !== 'webhook' || !sameSecret(key, hook.data.key)) return 'not_found';
    if (!hook.data.enabled) return 'disabled';
    const now = this.#now();
    if (now.getTime() - (this.#lastWebhook.get(id) ?? 0) < WEBHOOK_COOLDOWN_MS) return 'too_soon';
    this.#lastWebhook.set(id, now.getTime());

    this.#update(id, { lastCalledAt: now.toISOString() });
    void this.#fire(id, payload.trim().slice(0, PAYLOAD_LIMIT) || null);
    return 'ok';
  }

  /** Ein Beobachter hat passende Zeilen gefunden. */
  watched(id: string, lines: readonly string[], skipped = 0): void {
    const watcher = this.#store.get(id) as JarvObject<'watcher'> | undefined;
    if (watcher?.kind !== 'watcher' || !watcher.data.enabled || lines.length === 0) return;
    const more = skipped > 0 ? `\n… ${String(skipped)} more matching lines` : '';
    const payload = (lines.join('\n').slice(0, PAYLOAD_LIMIT) + more).trim();
    this.#update(id, { lastMatchAt: this.#now().toISOString() });
    void this.#fire(id, payload);
  }

  #schedules(): Schedule[] {
    return Object.values(this.#store.objects).filter((o): o is Schedule => o.kind === 'schedule');
  }

  #triggers(): Trigger[] {
    return Object.values(this.#store.objects).filter((o): o is Trigger => isTrigger(o));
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
    if (enabled && repeat.type === 'interval' && !lastRunAt) {
      // Abstände zählen ab der Erstellung, damit ein Neustart sie nicht verschiebt.
      next = nextSlot(new Date(schedule.createdAt), now, repeat.minutes);
    } else if (enabled) {
      next = nextRun(repeat, now, timeZone, lastRunAt ? new Date(lastRunAt) : null);
    }
    const nextRunAt = next?.toISOString() ?? null;
    if (nextRunAt !== schedule.data.nextRunAt) this.#update(schedule.id, { nextRunAt });
  }

  #run(schedule: Schedule, now: Date): void {
    const { repeat } = schedule.data;
    void this.#fire(schedule.id, null);
    const next = nextRun(repeat, now, this.timeZone(), now);
    const changes: Partial<ObjectData<'schedule'>> = {
      lastRunAt: now.toISOString(),
      nextRunAt: next?.toISOString() ?? null,
    };
    if (repeat.type === 'once') changes.enabled = false;
    this.#planned.set(
      schedule.id,
      JSON.stringify([repeat, changes.enabled ?? true, changes.lastRunAt, this.timeZone()]),
    );
    this.#update(schedule.id, changes);
  }

  /**
   * Ein Auslöser hat angeschlagen. Erst läuft sein Filter-Skript, wenn er eines hat: Bleibt
   * es still, endet der Durchgang; gibt es etwas aus, wird die Ausgabe zum Inhalt; schlägt
   * es fehl, steht der Grund am Auslöser. Dann wartet er die Verzögerung ab (als `pending`,
   * das `tick` später einlöst) oder weckt den Agenten sofort.
   */
  async #fire(id: string, payload: string | null): Promise<void> {
    const script = (this.#store.get(id) as Trigger | undefined)?.data.script;
    let content = payload;
    if (script) {
      const { output, error } = await this.#filter(script, payload);
      const trigger = this.#store.get(id) as Trigger | undefined;
      if (!trigger || !isTrigger(trigger)) return;
      if (trigger.data.scriptError !== error) this.#update(id, { scriptError: error });
      if (!output) return;
      content = output.slice(0, PAYLOAD_LIMIT);
    }
    const trigger = this.#store.get(id) as Trigger | undefined;
    if (!trigger || !isTrigger(trigger)) return;
    const { delayMinutes } = trigger.data;
    if (delayMinutes > 0) {
      const at = new Date(this.#now().getTime() + delayMinutes * 60_000).toISOString();
      this.#update(id, { pending: { at, payload: content } });
      return;
    }
    this.#wake(trigger, content);
  }

  /** Führt ein Filter-Skript mit dem Inhalt in `$JARVOS_PAYLOAD` aus. */
  async #filter(
    script: string,
    payload: string | null,
  ): Promise<{ output: string; error: string | null }> {
    if (!this.#runScript) return { output: '', error: 'Kein Arbeitsplatz eingerichtet.' };
    try {
      const result = await this.#runScript(script, SCRIPT_TIMEOUT_MS, {
        JARVOS_PAYLOAD: payload ?? '',
      });
      if (result.timedOut) {
        return { output: '', error: `Nach ${String(SCRIPT_TIMEOUT_MS / 1000)} s abgebrochen.` };
      }
      if (result.exitCode !== 0) {
        const reason = `Exit-Code ${String(result.exitCode)}: ${result.stderr.trim()}`;
        return { output: '', error: reason.slice(0, 1000) };
      }
      return { output: result.stdout.trim(), error: null };
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return { output: '', error: reason.slice(0, 1000) };
    }
  }

  #wake(trigger: Trigger, payload: string | null): void {
    const { owner, title, instruction } = trigger.data;
    this.event(owner, trigger.kind, title, instruction, trigger.id, payload);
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
    const {
      intervalMinutes,
      lastRunAt,
      agendas: last,
    } = effectiveSettings(settings.data).heartbeat;
    if (lastRunAt && now.getTime() - Date.parse(lastRunAt) < intervalMinutes * 60_000) return;

    const ready = this.#ready();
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
          `Open work right now:\n${lines.join('\n')}\n\nContinue what you can do yourself now. Remind the user only of what needs their attention, and suggest picking up a quiet project only if it looks unfinished.`,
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
    const objects = Object.values(this.#store.objects);
    objects
      .filter((o): o is JarvObject<'task'> => o.kind === 'task')
      .filter((t) => !t.data.done)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .forEach((t) => {
        add(t.data.owner, `- "${t.data.title}" (task ${t.id})`);
      });
    const owners = new Set(
      objects
        .filter((o): o is JarvObject<'conversation'> => o.kind === 'conversation')
        .map((c) => c.data.owner),
    );
    for (const owner of owners) {
      for (const project of idleProjects(this.#store.objects, owner, now)) {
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
  ): string | null {
    const conversationId = this.#mainConversation(owner);
    if (!conversationId) return null;
    this.#store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: {
          conversationId,
          role: 'event',
          text,
          event: { source, title, sourceId, payload },
        },
      },
      'system',
    );
    return conversationId;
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

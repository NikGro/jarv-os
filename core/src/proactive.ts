import { createHash, timingSafeEqual } from 'node:crypto';
import {
  effectiveSettings,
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
/** So viel vom Inhalt eines Webhooks, Beobachters oder Vorab-Skripts bekommt der Agent zu sehen. */
export const PAYLOAD_LIMIT = 4000;
/** Wie lange das Vorab-Skript eines Zeitplans laufen darf. */
const SCRIPT_TIMEOUT_MS = 120_000;

type Schedule = JarvObject<'schedule'>;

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
  /** Führt das Vorab-Skript eines Zeitplans im Arbeitsplatz aus; `null` ohne Arbeitsplatz. */
  runScript: ((script: string, timeoutMs: number) => Promise<CommandResult>) | null;
  now?: () => Date;
}

/**
 * Proaktivität: Herzschlag, Zeitpläne, Webhooks und Beobachter wecken den Agenten im Hauptchat der
 * Person, der sie gehören. Dafür legt der Core dort eine Ereignis-Nachricht an; der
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

  /** Führt fällige Zeitpläne aus und schlägt, wenn es Zeit ist. */
  tick(): void {
    const now = this.#now();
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

    const body = payload.trim().slice(0, PAYLOAD_LIMIT);
    this.#emit(
      hook.data.owner,
      'webhook',
      hook.data.title,
      hook.data.instruction,
      id,
      body || null,
    );
    this.#update(id, { lastCalledAt: now.toISOString() });
    return 'ok';
  }

  /** Ein Beobachter hat passende Zeilen gefunden. */
  watched(id: string, lines: readonly string[], skipped = 0): void {
    const watcher = this.#store.get(id) as JarvObject<'watcher'> | undefined;
    if (watcher?.kind !== 'watcher' || !watcher.data.enabled || lines.length === 0) return;
    const more = skipped > 0 ? `\n… ${String(skipped)} more matching lines` : '';
    const payload = (lines.join('\n').slice(0, PAYLOAD_LIMIT) + more).trim();
    this.#emit(
      watcher.data.owner,
      'watcher',
      watcher.data.title,
      watcher.data.instruction,
      id,
      payload,
    );
    this.#update(id, { lastMatchAt: this.#now().toISOString() });
  }

  #schedules(): Schedule[] {
    return Object.values(this.#store.objects).filter((o): o is Schedule => o.kind === 'schedule');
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
    const { title, instruction, repeat, owner, script } = schedule.data;
    if (script) void this.#runWithScript(schedule.id, script);
    else this.#emit(owner, 'schedule', title, instruction, schedule.id);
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
   * Ein Zeitplan mit Vorab-Skript: Gibt das Skript etwas aus, weckt es den Agenten mit der
   * Ausgabe als Daten. Bleibt es still, gibt es nichts zu tun. Schlägt es fehl, steht der
   * Grund am Zeitplan.
   */
  async #runWithScript(id: string, script: string): Promise<void> {
    let error: string | null = null;
    let output = '';
    if (!this.#runScript) {
      error = 'Kein Arbeitsplatz eingerichtet.';
    } else {
      try {
        const result = await this.#runScript(script, SCRIPT_TIMEOUT_MS);
        if (result.timedOut) error = `Nach ${String(SCRIPT_TIMEOUT_MS / 1000)} s abgebrochen.`;
        else if (result.exitCode !== 0)
          error = `Exit-Code ${String(result.exitCode)}: ${result.stderr.trim()}`;
        else output = result.stdout.trim();
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
    }
    const schedule = this.#store.get(id) as Schedule | undefined;
    if (schedule?.kind !== 'schedule') return;
    if (schedule.data.error !== error) this.#update(id, { error: error?.slice(0, 1000) ?? null });
    if (!output) return;
    const { owner, title, instruction } = schedule.data;
    this.#emit(owner, 'schedule', title, instruction, id, output.slice(0, PAYLOAD_LIMIT));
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
        const conversationId = this.#emit(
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

  #emit(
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

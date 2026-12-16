import { createHash, timingSafeEqual } from 'node:crypto';
import type { EventSource, JarvObject, ObjectData } from '@jarvos/schema';
import type { Store } from './store.js';
import { inQuietHours, isTimeZone, nextRun, systemTimeZone, wallClock } from './time.js';

/** Fester Rhythmus des Herzschlags; nicht einstellbar. */
export const HEARTBEAT_MS = 30 * 60_000;
/** Wie oft der Core nach fälligen Zeitplänen schaut. */
const TICK_MS = 20_000;
/** Ein kurz verpasster Lauf (Core war aus) wird nachgeholt, ein länger verpasster übersprungen. */
const CATCH_UP_MS = 60 * 60_000;
/** Mindestabstand zwischen zwei Aufrufen desselben Webhooks. */
const WEBHOOK_COOLDOWN_MS = 10_000;
/** So viel vom Inhalt eines Webhooks bekommt der Agent zu sehen. */
export const WEBHOOK_PAYLOAD_LIMIT = 4000;

type Schedule = JarvObject<'schedule'>;
type Settings = JarvObject<'settings'>;

export type WebhookResult = 'ok' | 'not_found' | 'disabled' | 'too_soon';

export interface ProactiveOptions {
  store: Store;
  /** Ob der Agent gerade arbeiten kann (Claude verbunden). Sonst schweigt der Herzschlag. */
  ready: () => boolean;
  now?: () => Date;
}

/** Legt beim ersten Start die Einstellungen an. */
export function ensureSettings(store: Store): void {
  if (!Object.values(store.objects).some((o) => o.kind === 'settings')) {
    store.dispatch({ type: 'object.create', kind: 'settings', data: {} }, 'system');
  }
}

/**
 * Proaktivität: Herzschlag, Zeitpläne und Webhooks wecken den Agenten im Hauptgespräch.
 * Dafür legt der Core dort eine Ereignis-Nachricht an; der Chat-Dienst beantwortet sie wie
 * eine Nachricht des Nutzers, mit dem aktuellen Kontext.
 */
export class Proactive {
  readonly #store: Store;
  readonly #ready: () => boolean;
  readonly #now: () => Date;
  /** Wofür `nextRunAt` zuletzt berechnet wurde, je Zeitplan. */
  readonly #planned = new Map<string, string>();
  readonly #lastWebhook = new Map<string, number>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #unsubscribe: (() => void) | undefined;

  constructor({ store, ready, now = () => new Date() }: ProactiveOptions) {
    this.#store = store;
    this.#ready = ready;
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
    const zone = this.#settings()?.data.timezone;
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

    const body = payload.trim().slice(0, WEBHOOK_PAYLOAD_LIMIT);
    this.#emit('webhook', hook.data.title, hook.data.instruction, id, body || null);
    this.#update(id, { lastCalledAt: now.toISOString() });
    return 'ok';
  }

  #schedules(): Schedule[] {
    return Object.values(this.#store.objects).filter((o): o is Schedule => o.kind === 'schedule');
  }

  #settings(): Settings | undefined {
    return Object.values(this.#store.objects).find((o): o is Settings => o.kind === 'settings');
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
    const { title, instruction, repeat } = schedule.data;
    this.#emit('schedule', title, instruction, schedule.id);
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
   * Der Herzschlag: Ohne Modell schaut der Core alle 30 Minuten auf die offene Arbeit
   * (Aufgaben des Agenten, fällige und überfällige Aufgaben). Nur wenn es welche gibt und
   * sie sich seit dem letzten Wecken geändert hat, weckt er den Agenten. In den Ruhezeiten
   * wartet er, bis sie enden.
   */
  #heartbeat(now: Date): void {
    const settings = this.#settings();
    if (!settings) return;
    const { lastRunAt, agenda: lastAgenda } = settings.data.heartbeat;
    if (lastRunAt && now.getTime() - Date.parse(lastRunAt) < HEARTBEAT_MS) return;

    const timeZone = this.timeZone();
    const lines = this.#agenda(now, timeZone);
    const agenda = lines.length > 0 ? fingerprint(lines) : '';
    const quiet = inQuietHours(now, timeZone, settings.data.quietHours);
    const wake = agenda !== '' && agenda !== lastAgenda && !quiet && this.#ready();
    if (wake) {
      this.#emit(
        'heartbeat',
        '',
        `Open work right now:\n${lines.join('\n')}\n\nContinue what you can do yourself now. Remind the user only of what needs their attention today.`,
        null,
      );
    }
    this.#update(settings.id, {
      heartbeat: {
        lastRunAt: now.toISOString(),
        // Was in den Ruhezeiten anstand, soll danach noch wecken.
        agenda: wake || agenda === '' ? agenda : lastAgenda,
      },
    });
  }

  #agenda(now: Date, timeZone: string): string[] {
    const { year, month, day } = wallClock(now, timeZone);
    const today = `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return Object.values(this.#store.objects)
      .filter((o): o is JarvObject<'task'> => o.kind === 'task')
      .filter((t) => !t.data.done)
      .filter((t) => t.data.assignee === 'agent' || (t.data.due !== null && t.data.due <= today))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((t) => {
        const due = t.data.due
          ? t.data.due < today
            ? `, overdue since ${t.data.due}`
            : ', due today'
          : '';
        return `- "${t.data.title}" (task ${t.id}, for ${t.data.assignee}${due})`;
      });
  }

  /** Das Hauptgespräch: das, in dem der Nutzer zuletzt geschrieben hat. */
  #mainConversation(): string {
    const objects = Object.values(this.#store.objects);
    const latest = objects
      .filter((o): o is JarvObject<'message'> => o.kind === 'message')
      .filter((m) => m.data.role === 'user')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .find((m) => this.#store.get(m.data.conversationId));
    if (latest) return latest.data.conversationId;
    const conversation = objects
      .filter((o) => o.kind === 'conversation')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return (
      conversation?.id ??
      this.#store.dispatch({ type: 'object.create', kind: 'conversation', data: {} }, 'system').id
    );
  }

  #emit(
    source: EventSource,
    title: string,
    text: string,
    sourceId: string | null,
    payload: string | null = null,
  ): void {
    this.#store.dispatch(
      {
        type: 'object.create',
        kind: 'message',
        data: {
          conversationId: this.#mainConversation(),
          role: 'event',
          text,
          event: { source, title, sourceId, payload },
        },
      },
      'system',
    );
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

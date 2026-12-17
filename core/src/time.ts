import type { Repeat } from '@jarvos/schema';

/** Datum und Uhrzeit, wie sie in einer Zeitzone auf der Uhr stehen. */
interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sonntag */
  weekday: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
    });
    formatters.set(timeZone, format);
  }
  return format;
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Ob die Zeitzone bekannt ist. */
export function isTimeZone(timeZone: string): boolean {
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** Die Zeitzone des Systems, auf dem der Core läuft. */
export function systemTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function wallClock(date: Date, timeZone: string): WallClock {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: weekdays.indexOf(parts.weekday ?? ''),
  };
}

/** Abstand der Zeitzone zu UTC in Millisekunden zu einem Zeitpunkt. */
function offset(date: Date, timeZone: string): number {
  const c = wallClock(date, timeZone);
  const seconds = date.getUTCSeconds() * 1000 + date.getUTCMilliseconds();
  return Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute) + seconds - date.getTime();
}

/**
 * Der Zeitpunkt, zu dem die Uhr in der Zeitzone diese Zeit zeigt. Fällt sie in die
 * Umstellung auf Sommerzeit, gilt die Zeit danach.
 */
export function fromWallClock(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offset(new Date(guess), timeZone);
  return new Date(guess - offset(new Date(first), timeZone));
}

const parseTime = (time: string): [number, number] => {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return [hour, minute];
};

/**
 * Wann ein Zeitplan nach `after` als Nächstes läuft, oder `null`, wenn nie mehr.
 * `lastRunAt` ist der letzte Lauf (bei Abständen der Bezugspunkt).
 */
export function nextRun(
  repeat: Repeat,
  after: Date,
  timeZone: string,
  lastRunAt: Date | null,
): Date | null {
  switch (repeat.type) {
    case 'once': {
      const at = new Date(repeat.at);
      return lastRunAt ? null : at;
    }
    case 'interval': {
      const step = repeat.minutes * 60_000;
      if (!lastRunAt) return new Date(after.getTime() + step);
      const next = lastRunAt.getTime() + step;
      // Verpasste Läufe (Core war aus) werden nicht nachgeholt, nur einer sofort.
      return new Date(Math.max(next, after.getTime()));
    }
    case 'daily': {
      const [hour, minute] = parseTime(repeat.time);
      const today = wallClock(after, timeZone);
      for (let add = 0; add <= 7; add++) {
        const day = new Date(Date.UTC(today.year, today.month - 1, today.day + add));
        if (!repeat.days.includes(day.getUTCDay())) continue;
        const at = fromWallClock(
          day.getUTCFullYear(),
          day.getUTCMonth() + 1,
          day.getUTCDate(),
          hour,
          minute,
          timeZone,
        );
        if (at.getTime() > after.getTime()) return at;
      }
      return null;
    }
  }
}

/** Ob ein Zeitpunkt in den Ruhezeiten liegt. Der Zeitraum darf über Mitternacht gehen. */
export function inQuietHours(
  date: Date,
  timeZone: string,
  quiet: { start: string; end: string } | null,
): boolean {
  if (!quiet || quiet.start === quiet.end) return false;
  const { hour, minute } = wallClock(date, timeZone);
  const now = hour * 60 + minute;
  const [sh, sm] = parseTime(quiet.start);
  const [eh, em] = parseTime(quiet.end);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

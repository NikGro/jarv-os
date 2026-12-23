import { DatabaseSync } from 'node:sqlite';
import type { Consumption, ConsumptionPurpose, Tokens } from '@jarvos/schema';

/** So lange bleiben Messwerte liegen. */
const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS consumption (
    at TEXT NOT NULL,
    purpose TEXT NOT NULL,
    model TEXT NOT NULL,
    input INTEGER NOT NULL,
    cache_read INTEGER NOT NULL,
    cache_write INTEGER NOT NULL,
    output INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS consumption_at ON consumption(at);
  CREATE TABLE IF NOT EXISTS consumption_sessions (
    session TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    totals TEXT NOT NULL
  );
`;

/** Der Stand je Modell, wie ihn ein Anbieter für eine Sitzung meldet. */
export type Totals = Record<string, Tokens>;

const keys = ['input', 'cacheRead', 'cacheWrite', 'output'] as const;

/** Misst, was die Modelle verbrauchen, je Zweck und Modell. */
export class Meter {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#db = new DatabaseSync(path);
    this.#db.exec('PRAGMA journal_mode = WAL;');
    this.#db.exec(SCHEMA);
    this.#now = now;
  }

  record(purpose: ConsumptionPurpose, model: string, tokens: Tokens): void {
    if (keys.every((key) => tokens[key] <= 0)) return;
    const now = this.#now();
    this.#db
      .prepare('INSERT INTO consumption VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(now.toISOString(), purpose, model, ...keys.map((key) => tokens[key]));
    const before = new Date(now.getTime() - KEEP_DAYS * DAY_MS).toISOString();
    this.#db.prepare('DELETE FROM consumption WHERE at < ?').run(before);
    this.#db.prepare('DELETE FROM consumption_sessions WHERE at < ?').run(before);
  }

  /**
   * Was seit dem letzten Stand einer Sitzung dazukam. Der Anbieter zählt über alle Läufe weiter;
   * ist der Stand einer fortgesetzten Sitzung unbekannt, gilt er als Anfang und zählt nicht.
   */
  since(session: string, totals: Totals, resumed: boolean): Totals {
    const row = this.#db
      .prepare('SELECT totals FROM consumption_sessions WHERE session=?')
      .get(session) as { totals: string } | undefined;
    this.#db
      .prepare(
        `INSERT INTO consumption_sessions VALUES (?, ?, ?)
         ON CONFLICT(session) DO UPDATE SET at=excluded.at, totals=excluded.totals`,
      )
      .run(session, this.#now().toISOString(), JSON.stringify(totals));
    if (!row) return resumed ? {} : totals;
    const known = JSON.parse(row.totals) as Totals;
    return Object.fromEntries(
      Object.entries(totals).map(([model, tokens]) => {
        const before = known[model];
        // Ein kleinerer Stand heißt: Der Anbieter hat neu zu zählen begonnen.
        if (!before || keys.some((key) => tokens[key] < before[key])) return [model, tokens];
        const { input, cacheRead, cacheWrite, output } = before;
        return [
          model,
          {
            input: tokens.input - input,
            cacheRead: tokens.cacheRead - cacheRead,
            cacheWrite: tokens.cacheWrite - cacheWrite,
            output: tokens.output - output,
          },
        ];
      }),
    );
  }

  /** Der Verbrauch der letzten Tage, je Zweck und Modell. */
  read(days: number): Consumption[] {
    return this.#db
      .prepare(
        `SELECT purpose, model, COUNT(*) AS runs, SUM(input) AS input, SUM(cache_read) AS cacheRead,
           SUM(cache_write) AS cacheWrite, SUM(output) AS output
         FROM consumption WHERE at >= ? GROUP BY purpose, model`,
      )
      .all(new Date(this.#now().getTime() - days * DAY_MS).toISOString())
      .map((row) => ({ ...row }) as unknown as Consumption);
  }

  close(): void {
    this.#db.close();
  }
}

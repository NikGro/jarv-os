import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AccountStatus } from '@jarvos/schema';
import { Emitter } from './emitter.js';
import { readJson, writeJson } from './sealed.js';

/** Umgebungsvariable, über die Claude Code das Token des Abos erwartet. */
export const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN';

/** Tokens von `claude setup-token` beginnen mit `sk-ant-`. */
const TOKEN_PATTERN = /^sk-ant-[\w-]{20,}$/;

/** Fehler beim Verbinden, deren Text der Nutzer sehen darf. */
export class AccountError extends Error {}

export type Verdict = 'ok' | 'rejected' | 'unreachable';

/** Probiert ein Token mit einer kurzen echten Anfrage aus. */
export type VerifyToken = (token: string) => Promise<Verdict>;

/** Was der Agent zum Laufen braucht: das Token und eine Stelle, an die er Erfolg oder Ablehnung meldet. */
export interface Credentials {
  token(): string | undefined;
  report(ok: boolean, token?: string): void;
  /** Meldet, dass das Kontingent erschöpft ist (bis `until`), oder mit `false`, dass es wieder geht. */
  limit(until: string | null | false, token?: string): void;
}

interface Verification {
  fingerprint: string;
  state: 'unchecked' | 'working' | 'rejected';
  lastOkAt: string | null;
  limit?: AccountStatus['limit'];
}

function fingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Der Zugang zu Claude. Ein in der Oberfläche eingegebenes Token liegt als Datei
 * (nur für den Core lesbar) im Datenverzeichnis und hat Vorrang vor der Umgebungsvariable.
 * Der Agent hat keinen Zugriff darauf; zu den Clients geht nur der Zustand, nie das Token.
 */
export class ClaudeAccount implements Credentials {
  readonly changes = new Emitter();
  readonly #file: string;
  readonly #verificationFile: string;
  #state: 'unchecked' | 'working' | 'rejected' = 'unchecked';
  #lastOkAt: string | null = null;
  #limit: AccountStatus['limit'] = null;

  constructor(
    dir: string,
    private readonly verify: VerifyToken,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly now: () => Date = () => new Date(),
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.#file = join(dir, 'claude-token');
    this.#verificationFile = join(dir, 'claude-status.json');
    try {
      const verified = readJson<Verification | null>(this.#verificationFile, null);
      const token = this.token();
      if (token && verified?.fingerprint === fingerprint(token)) {
        this.#state = verified.state;
        this.#lastOkAt = verified.lastOkAt;
        this.#limit = verified.limit ?? null;
      }
    } catch (error) {
      console.warn('Claude-Prüfstatus konnte nicht geladen werden', error);
    }
  }

  #stored(): string | undefined {
    try {
      return readFileSync(this.#file, 'utf8').trim() || undefined;
    } catch {
      return undefined;
    }
  }

  #fromEnv(): string | undefined {
    return this.env[TOKEN_ENV]?.trim() || undefined;
  }

  token(): string | undefined {
    return this.#stored() ?? this.#fromEnv();
  }

  status(): AccountStatus {
    const source = this.#stored() ? 'stored' : this.#fromEnv() ? 'env' : null;
    return {
      connected: source ? ['claude'] : [],
      state: source ? this.#state : 'missing',
      source,
      lastOkAt: this.#lastOkAt,
      limit: this.#currentLimit(),
    };
  }

  report(ok: boolean, token = this.token()): void {
    if (!token || token !== this.token()) return;
    if (ok) {
      this.#lastOkAt = this.now().toISOString();
      this.limit(false);
    }
    const state = ok ? 'working' : 'rejected';
    this.#saveStatus(token, state);
    this.#setState(state);
  }

  #saveStatus(token: string, state = this.#state): void {
    try {
      writeJson(this.#verificationFile, {
        fingerprint: fingerprint(token),
        state,
        lastOkAt: this.#lastOkAt,
        limit: this.#limit,
      } satisfies Verification);
    } catch (error) {
      console.warn('Claude-Prüfstatus konnte nicht gespeichert werden', error);
    }
  }

  limit(until: string | null | false, token = this.token()): void {
    if (!token || token !== this.token()) return;
    const next = until === false ? null : { until };
    const same = next === null ? this.#limit === null : this.#limit?.until === next.until;
    if (same) return;
    this.#limit = next;
    this.#saveStatus(token);
    this.changes.emit();
  }

  /** Ein Limit mit bekannter Rücksetzzeit gilt nur bis dahin. */
  #currentLimit(): AccountStatus['limit'] {
    const until = this.#limit?.until;
    if (until && Date.parse(until) <= this.now().getTime()) this.#limit = null;
    return this.#limit;
  }

  /** Prüft das Token und speichert es nur, wenn Claude es annimmt. */
  async connect(input: string): Promise<AccountStatus> {
    const token = input.trim();
    if (!TOKEN_PATTERN.test(token)) {
      throw new AccountError('Das sieht nicht wie ein Token von „claude setup-token“ aus.');
    }
    await this.#verify(token);
    writeFileSync(this.#file, token, { mode: 0o600 });
    this.report(true);
    this.changes.emit();
    return this.status();
  }

  /** Probiert das aktuelle Token erneut aus. */
  async check(): Promise<AccountStatus> {
    const token = this.token();
    if (!token) throw new AccountError('Es ist noch kein Claude-Konto verbunden.');
    try {
      await this.#verify(token);
      this.report(true, token);
    } catch (error) {
      if (error instanceof RejectedError) this.report(false, token);
      throw error;
    }
    return this.status();
  }

  /** Entfernt das gespeicherte Token. Ein Token aus der Umgebungsvariable bleibt bestehen. */
  disconnect(): AccountStatus {
    rmSync(this.#file, { force: true });
    rmSync(this.#verificationFile, { force: true });
    this.#lastOkAt = null;
    this.#state = 'unchecked';
    this.#limit = null;
    this.changes.emit();
    return this.status();
  }

  async #verify(token: string): Promise<void> {
    const verdict = await this.verify(token);
    if (verdict === 'rejected') throw new RejectedError('Claude hat das Token abgelehnt.');
    if (verdict === 'unreachable') {
      throw new AccountError(
        'Claude ist gerade nicht erreichbar. Bitte später noch einmal versuchen.',
      );
    }
  }

  #setState(state: 'working' | 'rejected'): void {
    if (state === this.#state) return;
    this.#state = state;
    this.changes.emit();
  }
}

class RejectedError extends AccountError {}

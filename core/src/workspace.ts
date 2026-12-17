import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  TERMINAL_PATH,
  type CommandResult,
  type WorkspaceEntry,
  type WorkspaceFile,
  type WorkspaceStatus,
} from '@jarvos/schema';
import WebSocket from 'ws';
import { Emitter } from './emitter.js';

/** Fehler des Arbeitsplatzes, deren Text der Nutzer sehen darf. */
export class WorkspaceError extends Error {}

/** Wie lange eine Anfrage an den Arbeitsplatz höchstens dauert (Befehle bringen ihr eigenes Limit mit). */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Liest den gemeinsamen Schlüssel mit dem Arbeitsplatz oder legt ihn an. Er liegt in einem
 * Volume, das nur Core und Arbeitsplatz einbinden.
 */
export function ensureWorkspaceKey(file: string): string {
  try {
    const key = readFileSync(file, 'utf8').trim();
    if (key) return key;
  } catch {
    // Noch keiner da.
  }
  mkdirSync(dirname(file), { recursive: true });
  const key = randomBytes(32).toString('base64url');
  writeFileSync(file, key, { mode: 0o600 });
  return key;
}

/**
 * Der Arbeitsplatz des Agenten: ein eigener Linux-Container mit Shell und Dateien.
 * Der Core spricht mit dem Dienst darin über das interne Netz.
 */
export class Workspace {
  /** Meldet Änderungen an Dateien, damit offene Dateiansichten neu laden. */
  readonly changes = new Emitter();
  #home: string | null = null;

  constructor(
    private readonly url: string,
    private readonly key: string,
  ) {}

  async status(): Promise<WorkspaceStatus> {
    try {
      const response = await fetch(new URL('/health', this.url), {
        signal: AbortSignal.timeout(3000),
      });
      const { home } = (await response.json()) as { home: string };
      this.#home = home;
      return { state: 'online', home };
    } catch {
      return { state: 'offline', home: this.#home };
    }
  }

  async #call<T>(path: string, body: unknown, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
    let response: Response;
    try {
      response = await fetch(new URL(path, this.url), {
        method: 'POST',
        headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new WorkspaceError('Der Arbeitsplatz antwortet nicht.');
    }
    const result = (await response.json().catch(() => ({}))) as { result?: T; error?: string };
    if (!response.ok) throw new WorkspaceError(result.error ?? response.statusText);
    return result.result as T;
  }

  async exec(command: string, options: { cwd?: string; timeoutMs?: number } = {}) {
    const result = await this.#call<CommandResult>(
      '/exec',
      { command, ...options },
      (options.timeoutMs ?? 120_000) + 10_000,
    );
    this.changes.emit();
    return result;
  }

  list(path = ''): Promise<WorkspaceEntry[]> {
    return this.#call('/files/list', { path });
  }

  read(path: string): Promise<WorkspaceFile> {
    return this.#call('/files/read', { path });
  }

  async write(path: string, content: string): Promise<void> {
    await this.#call('/files/write', { path, content });
    this.changes.emit();
  }

  async mkdir(path: string): Promise<void> {
    await this.#call('/files/mkdir', { path });
    this.changes.emit();
  }

  async remove(path: string): Promise<void> {
    await this.#call('/files/delete', { path });
    this.changes.emit();
  }

  /** Öffnet ein Terminal im Arbeitsplatz. */
  terminal(cols: number, rows: number): WebSocket {
    const url = new URL(TERMINAL_PATH, this.url);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('cols', String(cols));
    url.searchParams.set('rows', String(rows));
    return new WebSocket(url, { headers: { authorization: `Bearer ${this.key}` } });
  }
}

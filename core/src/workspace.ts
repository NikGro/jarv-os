import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  type BrowserAction,
  type BrowserView,
  COMMAND_HISTORY_LIMIT,
  COMMAND_HISTORY_OUTPUT,
  FILE_DOWNLOAD_PATH,
  WATCH_PATH,
  WatchOutput,
  type PackageHit,
  type PdfPage,
  type Programs,
  type ProgramSource,
  type SshHostKey,
  type SshRequest,
  type CommandRecord,
  type CommandResult,
  type WatchStart,
  type WorkspaceEntry,
  type WorkspaceFile,
  type WorkspaceStatus,
} from '@jarvos/schema';
import WebSocket from 'ws';
import { Emitter } from './emitter.js';
import type { WatchHandlers } from './watchers.js';

/** Ersetzt Passwörter in einer Ausgabe durch den Namen ihrer Variablen. */
export function redact(text: string, secrets: Record<string, string>): string {
  let result = text;
  for (const [name, value] of Object.entries(secrets)) {
    if (value) result = result.split(value).join(`[${name}]`);
  }
  return result;
}

/** Der Befehl, der ein Programm installiert. Namen sind geprüft (`ProgramName`). */
export function installCommand(source: ProgramSource, name: string): string {
  if (source === 'apt') return `sudo apt-get update && sudo apt-get install -y ${name}`;
  return source === 'pip' ? `pip install --upgrade ${name}` : `npm install --global ${name}`;
}

/** Fehler des Arbeitsplatzes, deren Text der Nutzer sehen darf. */
export class WorkspaceError extends Error {}

/** Wie lange eine Anfrage an den Arbeitsplatz höchstens dauert (Befehle bringen ihr eigenes Limit mit). */
const REQUEST_TIMEOUT_MS = 30_000;
/** Ein Browser-Schritt darf länger dauern: Start, Laden und Bildschirmfoto. */
const BROWSER_TIMEOUT_MS = 60_000;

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
  /** Meldet, wenn ein Befehl beginnt oder endet. */
  readonly commands = new Emitter();
  /** Meldet, wenn der Browser etwas Neues zeigt. */
  readonly browserViews = new Emitter();
  #home: string | null = null;
  #browserView: BrowserView | null = null;
  readonly #history: CommandRecord[] = [];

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

  async #post(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(new URL(path, this.url), {
        method: 'POST',
        headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    } catch {
      throw new WorkspaceError('Der Arbeitsplatz antwortet nicht.');
    }
    if (response.ok) return response;
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    throw new WorkspaceError(error ?? response.statusText);
  }

  async #call<T>(path: string, body: unknown, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
    const response = await this.#post(path, body, AbortSignal.timeout(timeoutMs));
    return ((await response.json()) as { result: T }).result;
  }

  /**
   * Führt einen Befehl aus. Er erscheint im Verlauf, schon während er läuft. `env` und
   * `secrets` kommen als Umgebungsvariablen dazu; die Werte der `secrets` sind in der Ausgabe
   * durch ihren Namen ersetzt.
   */
  async exec(
    command: string,
    {
      env = {},
      secrets = {},
      ...options
    }: {
      cwd?: string;
      timeoutMs?: number;
      env?: Record<string, string>;
      secrets?: Record<string, string>;
    } = {},
  ): Promise<CommandResult> {
    return this.#record(command, options.cwd ?? null, secrets, () =>
      this.#call<CommandResult>(
        '/exec',
        { command, ...options, env: { ...env, ...secrets } },
        (options.timeoutMs ?? 120_000) + 10_000,
      ),
    );
  }

  /** Verbindet sich per SSH mit einem anderen Rechner; `command` steht dafür im Verlauf. */
  ssh(request: SshRequest, command: string): Promise<CommandResult> {
    return this.#record(command, null, request.secret ? { SECRET: request.secret } : {}, () =>
      this.#call<CommandResult>('/ssh', request, request.timeoutMs + 10_000),
    );
  }

  /** Die Schlüssel eines Rechners; `null`, wenn dort kein SSH antwortet. */
  scanHost(host: string, port: number): Promise<SshHostKey | null> {
    return this.#call('/ssh/scan', { host, port });
  }

  async trustHost(host: string, port: number, lines: string): Promise<void> {
    await this.#call('/ssh/trust', { host, port, lines });
  }

  /** Führt etwas aus und zeigt es dabei im Verlauf. */
  async #record(
    command: string,
    cwd: string | null,
    secrets: Record<string, string>,
    run: () => Promise<CommandResult>,
  ): Promise<CommandResult> {
    const record: CommandRecord = {
      id: randomUUID(),
      command,
      cwd,
      startedAt: new Date().toISOString(),
      result: null,
    };
    this.#history.push(record);
    this.#history.splice(0, this.#history.length - COMMAND_HISTORY_LIMIT);
    this.commands.emit();
    try {
      const raw = await run();
      const result = {
        ...raw,
        stdout: redact(raw.stdout, secrets),
        stderr: redact(raw.stderr, secrets),
      };
      record.result = {
        ...result,
        stdout: result.stdout.slice(-COMMAND_HISTORY_OUTPUT),
        stderr: result.stderr.slice(-COMMAND_HISTORY_OUTPUT),
      };
      this.changes.emit();
      return result;
    } catch (error) {
      record.result = {
        exitCode: null,
        stdout: '',
        stderr: error instanceof Error ? error.message : String(error),
        timedOut: false,
        truncated: false,
        durationMs: Date.now() - Date.parse(record.startedAt),
      };
      throw error;
    } finally {
      this.commands.emit();
    }
  }

  /** Die letzten Befehle, ältester zuerst. */
  history(): CommandRecord[] {
    return [...this.#history];
  }

  async inventory(): Promise<{
    files: { path: string; fingerprint: string }[];
    truncated: boolean;
    cron: { fingerprint: string; schedules: string[] } | null;
  }> {
    type Page = {
      files: { path: string; fingerprint: string }[];
      truncated: boolean;
      cursor?: string | null;
      cron: { fingerprint: string; schedules: string[] } | null;
    };
    const files: Page['files'] = [];
    let cursor: string | undefined;
    for (;;) {
      const page: Page = await this.#call('/files/inventory', cursor ? { cursor } : {});
      for (const file of page.files) files.push(file);
      // Ältere Arbeitsplätze liefern eine gekürzte Einzelseite ohne Token.
      if (!page.cursor) return { files, truncated: page.truncated, cron: page.cron };
      cursor = page.cursor;
    }
  }

  list(path = ''): Promise<WorkspaceEntry[]> {
    return this.#call('/files/list', { path });
  }

  read(path: string): Promise<WorkspaceFile> {
    return this.#call('/files/read', { path });
  }

  pdf(path: string, page: number): Promise<PdfPage> {
    return this.#call('/files/pdf', { path, page });
  }

  /** Was installiert ist. */
  programs(): Promise<Programs> {
    return this.#call('/programs', {});
  }

  /** Sucht in den Debian-Paketquellen; beim ersten Mal lädt er dafür die Paketlisten. */
  searchPackages(query: string): Promise<PackageHit[]> {
    return this.#call('/programs/search', { query }, 110_000);
  }

  /** Trägt ein, wofür ein Programm da ist. */
  async describeProgram(source: ProgramSource, name: string, purpose: string): Promise<void> {
    await this.#call('/programs/describe', { source, name, purpose });
    this.changes.emit();
  }

  /** Installiert ein Programm oder bringt es auf den neuesten Stand. */
  installProgram(source: ProgramSource, name: string): Promise<CommandResult> {
    return this.exec(installCommand(source, name), { timeoutMs: 15 * 60_000 });
  }

  /** Der Inhalt einer Datei beliebiger Größe, Stück für Stück. */
  async download(
    path: string,
    signal: AbortSignal,
  ): Promise<{ body: ReadableStream<Uint8Array>; size: number }> {
    const { body, headers } = await this.#post(FILE_DOWNLOAD_PATH, { path }, signal);
    if (!body) throw new WorkspaceError('Der Arbeitsplatz antwortet nicht.');
    return { body, size: Number(headers.get('content-length')) };
  }

  async write(path: string, content: string, expected?: string): Promise<void> {
    await this.#call('/files/write', { path, content, expected });
    this.changes.emit();
  }

  /** Legt eine Datei beliebigen Inhalts ab. */
  async store(path: string, content: Uint8Array): Promise<void> {
    await this.#call('/files/store', { path, base64: Buffer.from(content).toString('base64') });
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

  /**
   * Steuert den Browser im Arbeitsplatz. Die Werte der `secrets` sind im Seitenbaum durch
   * ihren Namen ersetzt.
   */
  async browser(
    action: BrowserAction,
    secrets: Record<string, string> = {},
  ): Promise<BrowserView | null> {
    const view = await this.#call<BrowserView | null>('/browser', action, BROWSER_TIMEOUT_MS);
    this.#browserView = view && { ...view, snapshot: redact(view.snapshot, secrets) };
    this.browserViews.emit();
    return this.#browserView;
  }

  /** Was der Browser zuletzt gezeigt hat. */
  browserView(): BrowserView | null {
    return this.#browserView;
  }

  /** Leert das Zuhause des Arbeitsplatzes. */
  async clear(): Promise<void> {
    await this.#call('/clear', {}, 10 * 60_000);
    this.changes.emit();
  }

  /**
   * Startet einen Befehl im Arbeitsplatz, der jede Zeile meldet: Skript-Auslöser,
   * Hintergrundprozesse und Abläufe von Auslösern. Bricht die Verbindung ab, meldet er das
   * als Ende mit Fehler. Gibt zurück, wie man ihn beendet.
   */
  mcp() {
    const url = new URL('/mcp', this.url);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return new WebSocket(url, {
      headers: { authorization: 'Bearer ' + this.key },
      maxPayload: 1024 * 1024,
      handshakeTimeout: 8000,
    });
  }
  watch(start: WatchStart, on: WatchHandlers): () => void {
    const url = new URL(WATCH_PATH, this.url);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url, { headers: { authorization: `Bearer ${this.key}` } });
    let ended = false;
    const end = (code: number | null, error: string) => {
      if (ended) return;
      ended = true;
      on.exit(code, error);
    };
    socket.on('open', () => {
      socket.send(JSON.stringify(start));
    });
    socket.on('message', (raw, isBinary) => {
      if (isBinary || !Buffer.isBuffer(raw)) return;
      let output: WatchOutput;
      try {
        output = WatchOutput.parse(JSON.parse(raw.toString('utf8')));
      } catch {
        return;
      }
      if (output.type === 'line') on.line(output.text);
      else if (output.type === 'prompt') on.prompt?.(output.text, output.data);
      else if (output.type === 'event') on.event?.(output.data);
      else end(output.code, output.error);
    });
    socket.on('error', () => {
      end(null, 'Der Arbeitsplatz antwortet nicht.');
    });
    socket.on('close', () => {
      end(null, 'Die Verbindung zum Arbeitsplatz ist abgebrochen.');
    });
    return () => {
      ended = true;
      socket.close();
    };
  }
}

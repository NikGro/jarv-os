import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AccountStatus } from '@jarvos/schema';
import { AccountError, type ClaudeAccount } from './account.js';

/** So lange darf eine Anmeldung offen bleiben, dann wird sie abgebrochen. */
const LOGIN_MS = 10 * 60 * 1000;
/** So lange wartet der Core auf den Link und später auf das Token. */
const STEP_MS = 60 * 1000;
/**
 * Pause zwischen Code und Enter. Kommen beide in einem Stück, hält Claude Code alles für
 * eingefügten Text und schluckt das Enter; bei langen, echten Codes bliebe die Anmeldung hängen.
 */
const ENTER_DELAY_MS = 300;

/* eslint-disable no-control-regex -- Die Ausgabe einer Konsole besteht aus Steuerzeichen */

/** Der Link zur Anmeldung, als Hyperlink (OSC 8) oder als Text. */
const LINK = /\x1b\]8;[^;]*;(https:\/\/[^\x07\x1b]+)|(https:\/\/claude\.ai\/oauth\/authorize\S+)/;
const TOKEN = /sk-ant-oat[\w-]{20,}/;
/** Fehlermeldung von Claude Code, z. B. bei einem abgelaufenen Code. */
const FAILURE = /✘\s*([^\n]+)/;

/** Steuerzeichen der Konsole: Hyperlinks fallen weg, Cursorsprünge werden zu Leerzeichen. */
function plain(raw: string): string {
  return raw
    .replace(/\x1b\][^\x07]*\x07/g, '')
    .replace(/\x1b\[[0-9;?>]*[ -/]*[@-~]/g, ' ')
    .replace(/\x1b[=>()][0-9A-Za-z]?/g, '');
}

/* eslint-enable no-control-regex */

export interface LoginCommand {
  file: string;
  args: string[];
}

/** Claude Code aus dem Agent SDK, passend zu System und C-Bibliothek. */
function bundledClaude(): string {
  const require = createRequire(import.meta.resolve('@anthropic-ai/claude-agent-sdk'));
  const report = process.report.getReport() as { header?: { glibcVersionRuntime?: string } };
  const musl = process.platform === 'linux' && !report.header?.glibcVersionRuntime;
  const name = `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}${musl ? '-musl' : ''}`;
  return join(dirname(require.resolve(`${name}/package.json`)), 'claude');
}

/**
 * `claude setup-token` läuft nur in einem Terminal. `script` aus util-linux gibt ihm eines,
 * ohne native Module; die breite Zeile verhindert, dass der Link umbricht.
 */
export function setupTokenCommand(claude = bundledClaude()): LoginCommand {
  const quoted = `'${claude.replaceAll("'", "'\\''")}'`;
  return {
    file: 'script',
    args: ['-qfec', `stty cols 4000 rows 50; exec ${quoted} setup-token`, '/dev/null'],
  };
}

/**
 * Verbindet das Claude-Abo, ohne dass jemand einen Befehl eintippt: Der Core startet
 * `claude setup-token` im Hintergrund und reicht den Anmelde-Link an die Oberfläche. Nach
 * der Anmeldung zeigt Claude einen Code, den die Person einfügt; das Token, das Claude
 * daraufhin ausgibt, geht direkt in `ClaudeAccount` und nie zu einem Client.
 */
export class ClaudeLogin {
  #child: ChildProcessWithoutNullStreams | null = null;
  #home: string | null = null;
  #output = '';
  #url: string | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #listeners = new Set<() => void>();

  constructor(
    private readonly account: ClaudeAccount,
    private readonly command: () => LoginCommand = () => setupTokenCommand(),
  ) {}

  /** Startet eine neue Anmeldung und gibt den Link zurück. Eine offene wird abgebrochen. */
  async start(): Promise<string> {
    this.cancel();
    const home = mkdtempSync(join(tmpdir(), 'jarvos-anmeldung-'));
    const { file, args } = this.command();
    const child = spawn(file, args, {
      // Eigenes, leeres Zuhause: Die Anmeldung berührt keine anderen Daten von Claude Code
      env: { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: home, TERM: 'xterm-256color' },
      stdio: 'pipe',
    });
    this.#child = child;
    this.#home = home;
    this.#output = '';
    const collect = (chunk: Buffer) => {
      this.#output += chunk.toString('utf8');
      for (const listener of this.#listeners) listener();
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', () => {
      for (const listener of this.#listeners) listener();
    });
    child.on('exit', () => {
      if (this.#child === child) this.#child = null;
      for (const listener of this.#listeners) listener();
    });
    this.#timer = setTimeout(() => {
      this.cancel();
    }, LOGIN_MS);
    try {
      const match = await this.#waitFor(() => LINK.exec(this.#output));
      this.#url = match[1] ?? match[2] ?? '';
      return this.#url;
    } catch (error) {
      this.cancel();
      throw error;
    }
  }

  /** Gibt den Code aus dem Browser ein und verbindet das Token, das Claude dafür ausgibt. */
  async finish(code: string): Promise<AccountStatus> {
    const child = this.#child;
    if (!child) throw new AccountError('Die Anmeldung ist abgelaufen. Bitte neu starten.');
    const before = this.#output.length;
    try {
      child.stdin.write(code.trim());
      await new Promise((resolve) => setTimeout(resolve, ENTER_DELAY_MS));
      child.stdin.write('\r');
      const match = await this.#waitFor(() => {
        const text = plain(this.#output.slice(before));
        return TOKEN.exec(text) ?? FAILURE.exec(text);
      });
      if (!match[0].startsWith('sk-ant-')) {
        throw new AccountError(match[1]?.trim() ?? 'Claude hat den Code nicht angenommen.');
      }
      return await this.account.connect(match[0]);
    } finally {
      this.cancel();
    }
  }

  /** Der Link einer Anmeldung, die noch auf ihren Code wartet, etwa nach einem Neuladen der Seite. */
  pending(): string | null {
    return this.#child ? this.#url : null;
  }

  /** Bricht eine offene Anmeldung ab und räumt auf. */
  cancel(): void {
    this.#url = null;
    clearTimeout(this.#timer);
    this.#child?.kill();
    this.#child = null;
    if (this.#home) rmSync(this.#home, { recursive: true, force: true });
    this.#home = null;
  }

  /** Wartet, bis `test` etwas findet; bricht ab, wenn der Prozess endet oder es zu lange dauert. */
  #waitFor(test: () => RegExpExecArray | null): Promise<RegExpExecArray> {
    return new Promise((resolve, reject) => {
      const done = (error?: Error, match?: RegExpExecArray) => {
        clearTimeout(timer);
        this.#listeners.delete(check);
        if (match) resolve(match);
        else reject(error ?? new AccountError('Die Anmeldung ist abgebrochen.'));
      };
      const check = () => {
        const match = test();
        if (match) done(undefined, match);
        else if (!this.#child) done(new AccountError('Claude Code ist unerwartet beendet.'));
      };
      const timer = setTimeout(() => {
        done(new AccountError('Claude Code antwortet nicht. Bitte noch einmal versuchen.'));
      }, STEP_MS);
      this.#listeners.add(check);
      check();
    });
  }
}

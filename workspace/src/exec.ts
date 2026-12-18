import { spawn } from 'node:child_process';
import type { CommandResult } from '@jarvos/schema';

/** So viel Ausgabe pro Strom kommt höchstens zurück. */
export const OUTPUT_LIMIT = 64 * 1024;
export const DEFAULT_TIMEOUT_MS = 120_000;
export const MAX_TIMEOUT_MS = 30 * 60_000;

export interface ExecOptions {
  cwd: string;
  timeoutMs?: number;
  /** Zusätzliche Umgebungsvariablen, etwa Passwörter aus dem Tresor. */
  env?: Record<string, string>;
}

/**
 * Führt einen Befehl in einer Login-Shell aus und sammelt die Ausgabe. Läuft er zu lange,
 * endet die ganze Prozessgruppe, damit keine Kindprozesse übrig bleiben.
 */
export function execute(
  command: string,
  { cwd, timeoutMs, env }: ExecOptions,
): Promise<CommandResult> {
  const limit = Math.min(Math.max(timeoutMs ?? DEFAULT_TIMEOUT_MS, 1000), MAX_TIMEOUT_MS);
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn('bash', ['-lc', command], {
      cwd,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...env, TERM: 'dumb', PAGER: 'cat', GIT_PAGER: 'cat' },
    });
    let truncated = false;
    let timedOut = false;
    const collect = () => {
      const chunks: Buffer[] = [];
      let size = 0;
      return {
        add(chunk: Buffer) {
          if (size >= OUTPUT_LIMIT) {
            truncated = true;
            return;
          }
          const part = chunk.subarray(0, OUTPUT_LIMIT - size);
          if (part.length < chunk.length) truncated = true;
          chunks.push(part);
          size += part.length;
        },
        text: () => Buffer.concat(chunks).toString('utf8'),
      };
    };
    const stdout = collect();
    const stderr = collect();
    child.stdout.on('data', (chunk: Buffer) => {
      stdout.add(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr.add(chunk);
    });
    const kill = (signal: NodeJS.Signals) => {
      try {
        if (child.pid) process.kill(-child.pid, signal);
      } catch {
        // Schon beendet.
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill('SIGTERM');
      setTimeout(() => {
        kill('SIGKILL');
      }, 2000).unref();
    }, limit);
    const finish = (exitCode: number | null) => {
      clearTimeout(timer);
      resolve({
        exitCode,
        stdout: stdout.text(),
        stderr: stderr.text(),
        timedOut,
        truncated,
        durationMs: Date.now() - started,
      });
    };
    child.on('error', (error) => {
      stderr.add(Buffer.from(error.message));
      finish(null);
    });
    child.on('close', (code) => {
      finish(code);
    });
  });
}

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { PAYLOAD_LIMIT, WATCHER_LINE_LIMIT, type WatchStart } from '@jarvos/schema';

/** So viele Zeilen nennt ein mit Fehler beendeter Befehl als Grund. */
const TAIL_LINES = 5;
const ERROR_LIMIT = 1000;
/** Hier liegen `jarvos-prompt` und `jarvos-event`; der Ordner kommt vorn in den `PATH` jedes Befehls. */
const BIN = fileURLToPath(new URL('../bin', import.meta.url));

export interface WatchHandlers {
  line: (text: string) => void;
  /** Nur mit `prompts`: Der Befehl hat `jarvos-prompt` aufgerufen. */
  prompt: (text: string, data: string | null) => void;
  /** Nur mit `prompts`: Der Befehl hat `jarvos-event` aufgerufen. */
  event: (data: string) => void;
  exit: (code: number | null, error: string) => void;
}

type Call = { type: 'prompt'; text: string; data: string | null } | { type: 'event'; data: string };

/** Liest eine Zeile, die `jarvos-prompt` oder `jarvos-event` geschrieben hat; Unlesbares fällt weg. */
function parseCall(line: string): Call | null {
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value !== 'object' || value === null) return null;
    const { type, text, data } = value as Record<string, unknown>;
    if (type === 'event') {
      return typeof data === 'string' && data.trim()
        ? { type, data: data.slice(0, PAYLOAD_LIMIT) }
        : null;
    }
    if (type !== 'prompt' || typeof text !== 'string' || !text.trim()) return null;
    return {
      type,
      text: text.slice(0, PAYLOAD_LIMIT),
      data: typeof data === 'string' ? data.slice(0, PAYLOAD_LIMIT) : null,
    };
  } catch {
    return null;
  }
}

/**
 * Startet einen Befehl in einer Login-Shell mit Zeilenpuffer und meldet jede Zeile seiner
 * Ausgabe und Fehler. Mit `prompts` bekommt er Kanal 3, über den `jarvos-prompt` den Agenten
 * weckt und `jarvos-event` dem Ereignis-Wächter Neues gibt. Endet der Befehl, nennt er seinen Exit-Code und bei Fehlern die letzten Zeilen.
 * Gibt zurück, wie man ihn beendet; dabei endet die ganze Prozessgruppe des Befehls.
 */
export function watch(
  { command, env = {}, prompts = false }: WatchStart,
  cwd: string,
  on: WatchHandlers,
) {
  const child = spawn('stdbuf', ['-oL', '-eL', 'bash', '-lc', command], {
    cwd,
    detached: true,
    stdio: prompts ? ['ignore', 'pipe', 'pipe', 'pipe'] : ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ...env,
      PATH: `${BIN}:${process.env.PATH ?? ''}`,
      TERM: 'dumb',
      PAGER: 'cat',
    },
  });

  const tail: string[] = [];
  let finished = false;

  for (const stream of [child.stdout, child.stderr]) {
    if (!stream) continue;
    createInterface({ input: stream }).on('line', (raw) => {
      const line = raw.slice(0, WATCHER_LINE_LIMIT);
      tail.push(line);
      if (tail.length > TAIL_LINES) tail.shift();
      if (!finished) on.line(line);
    });
  }
  const channel = child.stdio[3];
  if (channel instanceof Readable) {
    createInterface({ input: channel }).on('line', (line) => {
      const call = parseCall(line);
      if (!call || finished) return;
      if (call.type === 'prompt') on.prompt(call.text, call.data);
      else on.event(call.data);
    });
  }

  child.on('close', (code) => {
    if (finished) return;
    finished = true;
    on.exit(code, code === 0 ? '' : tail.join('\n').slice(-ERROR_LIMIT));
  });
  child.on('error', (error) => {
    if (finished) return;
    finished = true;
    on.exit(null, error.message);
  });

  return () => {
    finished = true;
    if (child.exitCode === null && child.signalCode === null && child.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // Schon beendet.
      }
    }
  };
}

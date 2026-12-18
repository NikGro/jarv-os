import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { WATCHER_LINE_LIMIT, type WatchStart } from '@jarvos/schema';

/** So viele ungefilterte Zeilen nennt ein beendeter Beobachter als Grund. */
const TAIL_LINES = 5;
const ERROR_LIMIT = 1000;

export interface WatchHandlers {
  line: (text: string) => void;
  exit: (code: number | null, error: string) => void;
}

/**
 * Startet einen Beobachter: Der Befehl läuft in einer Login-Shell mit Zeilenpuffer, seine
 * Ausgabe und Fehler gehen gemeinsam durch `grep -E`. `grep` prüft den Filter ohne
 * Rückverfolgung, ein ungünstiger Ausdruck legt also nichts lahm; ein leerer Filter lässt jede
 * Zeile durch. Endet der Befehl, nennt der Beobachter seinen Exit-Code und die letzten
 * Zeilen, auch ungefilterte. Gibt zurück, wie man ihn beendet; dabei endet die ganze
 * Prozessgruppe des Befehls.
 */
export function watch(
  { command, pattern, ignoreCase, env = {} }: WatchStart,
  cwd: string,
  on: WatchHandlers,
) {
  const child = spawn('stdbuf', ['-oL', '-eL', 'bash', '-lc', command], {
    cwd,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env, TERM: 'dumb', PAGER: 'cat' },
  });
  const grep = spawn('grep', ['--line-buffered', ignoreCase ? '-Ei' : '-E', '-e', pattern], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const tail: string[] = [];
  let grepError = '';
  let code: number | null = null;
  let finished = false;

  const kill = () => {
    if (child.exitCode === null && child.signalCode === null && child.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // Schon beendet.
      }
    }
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    const error = grepError || (code === 0 ? '' : tail.join('\n'));
    on.exit(code, error.slice(-ERROR_LIMIT));
  };

  for (const stream of [child.stdout, child.stderr]) {
    stream.pipe(grep.stdin, { end: false });
    createInterface({ input: stream }).on('line', (line) => {
      tail.push(line.slice(0, WATCHER_LINE_LIMIT));
      if (tail.length > TAIL_LINES) tail.shift();
    });
  }
  grep.stdin.on('error', () => {
    // grep ist schon beendet; sein Fehler kommt über stderr.
  });
  createInterface({ input: grep.stdout }).on('line', (line) => {
    on.line(line.slice(0, WATCHER_LINE_LIMIT));
  });
  grep.stderr.on('data', (chunk: Buffer) => {
    grepError = (grepError + chunk.toString('utf8')).trim();
  });

  child.on('close', (exitCode) => {
    code = exitCode;
    grep.stdin.end();
  });
  grep.on('close', (grepCode) => {
    // Ein kaputter Filter beendet grep (Code 2); dann hat auch der Befehl keinen Sinn mehr.
    if (grepCode === 2) kill();
    if (child.exitCode !== null || child.signalCode !== null) finish();
    else child.once('close', finish);
  });

  return () => {
    finished = true;
    kill();
    grep.kill();
  };
}

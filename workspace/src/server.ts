import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  TERMINAL_PATH,
  TerminalInput,
  WATCH_PATH,
  WatchStart,
  WORKSPACE_TEXT_LIMIT,
  type WatchOutput,
} from '@jarvos/schema';
import { WebSocketServer, type WebSocket } from 'ws';
import { execute } from './exec.js';
import { FilesError, HomeFiles } from './files.js';
import { watch } from './watch.js';

const TERMINAL_SCRIPT = fileURLToPath(new URL('./terminal.py', import.meta.url));
const MAX_BODY = WORKSPACE_TEXT_LIMIT + 64 * 1024;

export interface WorkspaceServerOptions {
  /** Das Zuhause, z. B. `/home/jarv`. */
  home: string;
  /** Gemeinsamer Schlüssel mit dem Core. */
  key: () => string | undefined;
}

class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function authorized(request: IncomingMessage, key: string | undefined): boolean {
  const given = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
  if (!key || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new RequestError(413, 'Anfrage zu groß.');
    chunks.push(chunk);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (typeof value !== 'object' || value === null) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new RequestError(400, 'Ungültiges JSON.');
  }
}

const text = (value: unknown, name: string): string => {
  if (typeof value !== 'string') throw new RequestError(400, `${name} fehlt.`);
  return value;
};

/** Nimmt aus einem Objekt nur die Einträge mit Textwerten. */
const stringRecord = (value: unknown): Record<string, string> =>
  typeof value === 'object' && value !== null
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      )
    : {};

/**
 * Der Dienst im Arbeitsplatz: Befehle, Dateien, ein Terminal und Beobachter, nur für den Core.
 * Er läuft als der Nutzer, dem der Arbeitsplatz gehört, und kann daher nicht mehr als
 * dessen Befehle.
 */
export function createWorkspaceServer({ home, key }: WorkspaceServerOptions): Server {
  const files = new HomeFiles(home);

  const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    '/exec': async (body) =>
      execute(text(body.command, 'command'), {
        cwd: files.resolve(typeof body.cwd === 'string' ? body.cwd : ''),
        ...(typeof body.timeoutMs === 'number' ? { timeoutMs: body.timeoutMs } : {}),
        env: stringRecord(body.env),
      }),
    '/files/list': (body) => files.list(typeof body.path === 'string' ? body.path : ''),
    '/files/read': (body) => files.read(text(body.path, 'path')),
    '/files/write': async (body) => {
      await files.write(text(body.path, 'path'), text(body.content, 'content'));
      return null;
    },
    '/files/mkdir': async (body) => {
      await files.mkdir(text(body.path, 'path'));
      return null;
    },
    '/files/delete': async (body) => {
      await files.remove(text(body.path, 'path'));
      return null;
    },
    '/clear': async () => {
      await files.clear();
      return null;
    },
  };

  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(body));
    };
    const path = new URL(request.url ?? '/', 'http://arbeitsplatz').pathname;
    if (path === '/health') {
      send(200, { ok: true, home });
      return;
    }
    if (!authorized(request, key())) {
      send(401, { error: 'Nicht berechtigt.' });
      return;
    }
    const route = routes[path];
    if (!route || request.method !== 'POST') {
      send(404, { error: 'Unbekannt.' });
      return;
    }
    readJson(request)
      .then(route)
      .then(
        (result) => {
          send(200, { result });
        },
        (error: unknown) => {
          if (error instanceof RequestError) send(error.status, { error: error.message });
          else if (error instanceof FilesError) send(400, { error: error.message });
          else {
            console.error('Anfrage fehlgeschlagen', error);
            send(500, { error: 'Interner Fehler' });
          }
        },
      );
  });

  /** Ein Beobachter: Die erste Nachricht sagt, was läuft; er endet mit der Verbindung. */
  const openWatch = (ws: WebSocket) => {
    const send = (output: WatchOutput) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(output));
    };
    let stop: (() => void) | undefined;
    ws.once('message', (raw, isBinary) => {
      let start: WatchStart;
      try {
        if (isBinary || !Buffer.isBuffer(raw)) throw new Error();
        start = WatchStart.parse(JSON.parse(raw.toString('utf8')));
      } catch {
        ws.close(1008, 'Ungültiger Beobachter');
        return;
      }
      stop = watch(start, home, {
        line: (text) => {
          send({ type: 'line', text });
        },
        exit: (code, error) => {
          send({ type: 'exit', code, error });
          ws.close(1000);
        },
      });
    });
    ws.on('close', () => {
      stop?.();
    });
  };

  /** Ein Terminal mit Shell im Zuhause, solange die Verbindung steht. */
  const openTerminal = (ws: WebSocket, url: URL) => {
    const size = (name: string, fallback: number) =>
      String(Math.min(Math.max(Number(url.searchParams.get(name)) || fallback, 10), 500));
    const shell = spawn('python3', ['-I', TERMINAL_SCRIPT, size('cols', 80), size('rows', 24)], {
      cwd: home,
      stdio: ['pipe', 'pipe', 'inherit', 'pipe'],
      env: { ...process.env, HOME: home },
    });
    const [stdin, stdout, , control] = shell.stdio as unknown as [
      NodeJS.WritableStream,
      NodeJS.ReadableStream,
      null,
      NodeJS.WritableStream,
    ];
    stdout.on('data', (chunk: Buffer) => {
      if (ws.readyState === ws.OPEN) ws.send(chunk);
    });
    shell.on('close', () => {
      ws.close(1000, 'Shell beendet');
    });
    ws.on('message', (raw, isBinary) => {
      if (isBinary || !Buffer.isBuffer(raw)) return;
      let parsed: ReturnType<typeof TerminalInput.safeParse>;
      try {
        parsed = TerminalInput.safeParse(JSON.parse(raw.toString('utf8')));
      } catch {
        return;
      }
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === 'input') stdin.write(message.data);
      else control.write(`${JSON.stringify({ cols: message.cols, rows: message.rows })}\n`);
    });
    ws.on('close', () => {
      stdin.end();
      shell.kill('SIGHUP');
    });
  };

  const channels: Partial<Record<string, (ws: WebSocket, url: URL) => void>> = {
    [TERMINAL_PATH]: openTerminal,
    [WATCH_PATH]: openWatch,
  };

  const sockets = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://arbeitsplatz');
    const open = channels[url.pathname];
    if (!open || !authorized(request, key())) {
      socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      open(ws, url);
    });
  });
  server.on('close', () => {
    sockets.close();
  });
  return server;
}

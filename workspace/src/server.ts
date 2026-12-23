import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import {
  BrowserAction,
  FILE_DOWNLOAD_PATH,
  ProgramName,
  ProgramPurpose,
  ProgramSource,
  SshHost,
  SshRequest,
  WATCH_PATH,
  WatchStart,
  MOVE_FILE_LIMIT,
  WORKSPACE_TEXT_LIMIT,
  type WatchOutput,
} from '@jarvos/schema';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { Browser, BrowserError } from './browser.js';
import { execute } from './exec.js';
import { FilesError, HomeFiles } from './files.js';
import { createInventoryReader } from './inventory.js';
import { openMcp } from './mcp.js';
import { pdfPage } from './pdf.js';
import { ProgramStore } from './programs.js';
import { scanHost, ssh, trustHost } from './ssh.js';
import { watch } from './watch.js';

/** Platz für den größten Text und für die größte Importdatei in Base64. */
const MAX_BODY = Math.max(WORKSPACE_TEXT_LIMIT, (MOVE_FILE_LIMIT * 4) / 3) + 64 * 1024;

export interface WorkspaceServerOptions {
  /** Das Zuhause, z. B. `/home/jarv`. */
  home: string;
  /** Gemeinsamer Schlüssel mit dem Core. */
  key: () => string | undefined;
  /** Pfad zu Chromium; ohne Angabe `JARVOS_CHROMIUM` oder `/usr/bin/chromium`. */
  chromium?: string;
  programs?: ProgramStore;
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
    // Auch eine zu große Anfrage wird bis zum Ende gelesen, sonst bliebe die Verbindung blockiert.
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) throw new RequestError(413, 'Anfrage zu groß.');
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (typeof value !== 'object' || value === null) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new RequestError(400, 'Ungültiges JSON.');
  }
}

const Port = z.number().int().min(1).max(65535);

/** Prüft einen Wert aus der Anfrage. */
function parse<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new RequestError(400, `${name} ist ungültig.`);
  return result.data;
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
 * Der Dienst im Arbeitsplatz: Befehle, Dateien, Browser und laufende Befehle, nur für den Core.
 * Er läuft als der Nutzer, dem der Arbeitsplatz gehört, und kann daher nicht mehr als
 * dessen Befehle.
 */
export function createWorkspaceServer({
  home,
  key,
  chromium,
  programs = new ProgramStore(home),
}: WorkspaceServerOptions): Server {
  const files = new HomeFiles(home);
  const browser = new Browser(home, chromium);
  const inventory = createInventoryReader(home);

  const routes: Record<string, (body: Record<string, unknown>) => Promise<unknown>> = {
    '/exec': async (body) =>
      execute(text(body.command, 'command'), {
        cwd: files.resolve(typeof body.cwd === 'string' ? body.cwd : ''),
        ...(typeof body.timeoutMs === 'number' ? { timeoutMs: body.timeoutMs } : {}),
        env: stringRecord(body.env),
      }),
    '/files/inventory': async (body) => {
      const result = await inventory.read(
        body.cursor === undefined ? undefined : text(body.cursor, 'cursor'),
      );
      if (!result) throw new RequestError(409, 'Bestandsprüfung bitte neu beginnen.');
      return result;
    },
    '/files/list': (body) => files.list(typeof body.path === 'string' ? body.path : ''),
    '/files/read': (body) => files.read(text(body.path, 'path')),
    '/files/write': async (body) => {
      await files.write(
        text(body.path, 'path'),
        text(body.content, 'content'),
        body.expected === undefined ? undefined : text(body.expected, 'expected'),
      );
      return null;
    },
    '/files/store': async (body) => {
      await files.store(
        text(body.path, 'path'),
        Buffer.from(text(body.base64, 'base64'), 'base64'),
      );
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
    '/files/pdf': (body) =>
      pdfPage(
        files.resolve(text(body.path, 'path')),
        parse(z.number().int().positive(), body.page, 'page'),
      ),
    '/browser': (body) => {
      const action = BrowserAction.safeParse(body);
      if (!action.success) throw new RequestError(400, 'Ungültige Browser-Aktion.');
      return browser.run(action.data);
    },
    '/programs': () => programs.list(),
    '/programs/search': (body) => programs.search(text(body.query, 'query')),
    '/programs/describe': async (body) => {
      await programs.describe(
        parse(ProgramSource, body.source, 'source'),
        parse(ProgramName, body.name, 'name'),
        parse(ProgramPurpose, body.purpose, 'purpose'),
      );
      return null;
    },
    '/ssh': (body) => ssh(parse(SshRequest, body, 'SSH-Anfrage'), home),
    '/ssh/scan': (body) =>
      scanHost(parse(SshHost, body.host, 'host'), parse(Port, body.port, 'port')),
    '/ssh/trust': async (body) => {
      await trustHost(
        home,
        parse(SshHost, body.host, 'host'),
        parse(Port, body.port, 'port'),
        text(body.lines, 'lines'),
      );
      return null;
    },
    '/clear': async () => {
      await browser.close();
      await programs.clear();
      await files.clear();
      await programs.reopen();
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
    if ((!route && path !== FILE_DOWNLOAD_PATH) || request.method !== 'POST') {
      send(404, { error: 'Unbekannt.' });
      return;
    }
    /** Der Inhalt einer Datei geht unverändert hinaus, alles andere als JSON. */
    const answer = async (body: Record<string, unknown>) => {
      if (route) {
        send(200, { result: await route(body) });
        return;
      }
      const { stream, size } = await files.open(text(body.path, 'path'));
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': size,
      });
      await pipeline(stream, response);
    };
    readJson(request)
      .then(answer)
      .catch((error: unknown) => {
        if (response.headersSent) response.destroy();
        else if (error instanceof RequestError) send(error.status, { error: error.message });
        else if (error instanceof FilesError || error instanceof BrowserError)
          send(400, { error: error.message });
        else {
          console.error('Anfrage fehlgeschlagen', error);
          send(500, { error: 'Interner Fehler' });
        }
      });
  });

  /** Ein laufender Befehl: Die erste Nachricht sagt, welcher; er endet mit der Verbindung. */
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
        ws.close(1008, 'Ungültiger Befehl');
        return;
      }
      stop = watch(start, home, {
        line: (text) => {
          send({ type: 'line', text });
        },
        prompt: (text, data) => {
          send({ type: 'prompt', text, data });
        },
        event: (data) => {
          send({ type: 'event', data });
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

  const channels: Partial<Record<string, (ws: WebSocket, url: URL) => void>> = {
    [WATCH_PATH]: openWatch,
    '/mcp': (ws) => {
      openMcp(ws, home);
    },
  };

  const sockets = new WebSocketServer({ noServer: true });
  server.on('close', () => {
    void inventory.close().catch(console.warn);
  });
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
    void browser.close();
  });
  return server;
}

import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

/** Größte Anfrage: eine Datei von 25 MiB als JSON, in Base64 oder mit maskierten Zeichen. */
const LIMIT = 40 * 1024 * 1024;
/** So lange darf der Core nach dem letzten Stück für seine Antwort brauchen. */
const ANSWER_TIMEOUT_MS = 35_000;
type Connection = { ws: WebSocket; pending: Map<number, ServerResponse>; alive: boolean };
const send = (ws: WebSocket, data: string | Buffer) =>
  new Promise<void>((resolve, reject) => {
    ws.send(data, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
function reply(res: ServerResponse, status: number, body: unknown = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(body));
}

/** Alle Pfade des Imports beginnen so. */
export const MOVES_PATH = '/moves/';

/**
 * Der Import früherer Assistenten: Der Projekt-Server hält nur die offenen Leitungen und
 * reicht jede Anfrage in Stücken durch, der Core quittiert erst nach lokaler Speicherung.
 */
export function createMoves() {
  const links = new Map<string, Connection>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  let inflight = 0;
  let last = 0;
  function request(req: IncomingMessage, res: ServerResponse): void {
    const match = /^\/moves\/([a-f0-9]{64})\/(login|upload|finish)$/.exec(req.url ?? '');
    const link = links.get(match?.[1] ?? '');
    if (!link || !match || req.method !== 'POST') {
      reply(res, 404);
      return;
    }
    const auth = req.headers.authorization;
    if (!auth || !/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)) {
      reply(res, 401);
      return;
    }
    if (link.pending.size >= 2 || inflight >= 32) {
      reply(res, 429);
      return;
    }
    if (Number(req.headers['content-length'] ?? 0) > LIMIT) {
      reply(res, 413);
      return;
    }
    last = (last + 1) % 2 ** 32;
    const id = last;
    inflight++;
    link.pending.set(id, res);
    let timer: NodeJS.Timeout | undefined;
    res.once('close', () => {
      inflight--;
      clearTimeout(timer);
      link.pending.delete(id);
    });
    forward(link, id, { action: match[2] ?? '', auth: auth.slice(7) }, req).then(
      () => {
        timer = setTimeout(() => {
          if (link.pending.delete(id)) reply(res, 504);
        }, ANSWER_TIMEOUT_MS);
      },
      () => {
        if (link.pending.delete(id)) reply(res, 503);
      },
    );
  }
  /** Schickt Anfang, Stücke und Ende; das nächste Stück liest er erst, wenn das letzte raus ist. */
  async function forward(
    { ws, pending }: Connection,
    id: number,
    head: { action: string; auth: string },
    req: IncomingMessage,
  ): Promise<void> {
    const number = Buffer.alloc(4);
    number.writeUInt32BE(id);
    await send(ws, JSON.stringify({ id, ...head }));
    let size = 0;
    let complete = false;
    try {
      for await (const part of req as AsyncIterable<Buffer>) {
        size += part.length;
        // Ist die Anfrage schon abgelehnt, wird der Rest angenommen, aber nicht mehr geschickt.
        const res = pending.get(id);
        if (!res) continue;
        if (size > LIMIT) {
          pending.delete(id);
          reply(res, 413);
        } else await send(ws, Buffer.concat([number, part]));
      }
      complete = pending.has(id);
    } finally {
      // Ohne vollständigen Inhalt verwirft der Core, was er schon hat.
      await send(ws, JSON.stringify({ id, end: true, complete }));
    }
  }
  function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const key = req.headers.authorization?.slice(7);
    if (
      req.url !== '/moves/connect' ||
      !key ||
      !/^[A-Za-z0-9_-]{43}$/.test(key) ||
      links.size >= 512
    ) {
      socket.destroy();
      return;
    }
    const route = createHash('sha256').update(key).digest('hex');
    wss.handleUpgrade(req, socket, head, (ws) => {
      links.get(route)?.ws.terminate();
      const link: Connection = { ws, pending: new Map(), alive: true };
      links.set(route, link);
      ws.on('error', () => {
        ws.terminate();
      });
      ws.on('pong', () => {
        link.alive = true;
      });
      ws.on('close', () => {
        if (links.get(route) === link) links.delete(route);
        for (const res of link.pending.values()) if (!res.headersSent) reply(res, 503);
        link.pending.clear();
      });
      ws.on('message', (raw) => {
        try {
          const { id, status, token } = z
            .object({
              id: z.number().int(),
              status: z.number().int().min(200).max(599),
              token: z.string().optional(),
            })
            .parse(
              JSON.parse(
                (Array.isArray(raw)
                  ? Buffer.concat(raw)
                  : Buffer.isBuffer(raw)
                    ? raw
                    : Buffer.from(raw)
                ).toString(),
              ),
            );
          const res = link.pending.get(id);
          if (res && !res.headersSent) {
            link.pending.delete(id);
            reply(res, status, { token });
          }
        } catch {
          ws.terminate();
        }
      });
    });
  }
  const keepAlive = setInterval(() => {
    for (const link of links.values()) {
      if (!link.alive) link.ws.terminate();
      else {
        link.alive = false;
        link.ws.ping();
      }
    }
  }, 25000);
  keepAlive.unref();
  function close(): void {
    clearInterval(keepAlive);
    for (const { ws } of links.values()) ws.terminate();
  }
  return { request, upgrade, close };
}

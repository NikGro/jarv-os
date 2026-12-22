import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

const LIMIT = 3 * 1024 * 1024;
type Connection = { ws: WebSocket; pending: Map<string, ServerResponse>; alive: boolean };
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
 * Der Import früherer Assistenten: Der Projekt-Server hält nur die offenen Leitungen, der Core
 * quittiert erst nach lokaler Speicherung.
 */
export function createMoves() {
  const links = new Map<string, Connection>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  let inflight = 0;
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
    const id = randomUUID();
    inflight++;
    link.pending.set(id, res);
    const timer = setTimeout(() => {
      if (link.pending.delete(id)) reply(res, 504);
    }, 35000);
    res.once('close', () => {
      inflight--;
      clearTimeout(timer);
      link.pending.delete(id);
    });
    const parts: Buffer[] = [];
    let size = 0;
    req.on('error', () => {
      res.destroy();
    });
    req.on('data', (part: Buffer) => {
      size += part.length;
      if (size <= LIMIT) parts.push(part);
      else if (!res.headersSent) reply(res, 413);
    });
    req.on('end', () => {
      if (res.headersSent || res.destroyed) return;
      if (link.ws.readyState !== WebSocket.OPEN) {
        reply(res, 503);
        return;
      }
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(parts).toString() || '{}');
      } catch {
        reply(res, 400);
        return;
      }
      link.ws.send(JSON.stringify({ id, action: match[2], auth: auth.slice(7), body }));
    });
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
              id: z.string(),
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

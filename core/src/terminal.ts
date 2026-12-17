import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { TerminalInput, UNAUTHORIZED_CLOSE_CODE } from '@jarvos/schema';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import type { Access } from './access.js';
import { authenticate } from './auth.js';
import { syncProtocol } from './gateway.js';
import type { Workspace } from './workspace.js';

/** Begrenzt die Größe, die der Browser für das Terminal melden darf. */
function size(value: string | null, fallback: number): number {
  return Math.min(Math.max(Math.trunc(Number(value)) || fallback, 10), 500);
}

/**
 * Reicht Terminals aus dem Browser an den Arbeitsplatz durch. Der Core prüft die Sitzung
 * und die Eingaben; der Schlüssel des Arbeitsplatzes verlässt ihn nie.
 */
export function createTerminalBridge(access: Access, workspace: Workspace) {
  const wss = new WebSocketServer({ noServer: true, handleProtocols: syncProtocol });
  const sessions = new Map<WebSocket, string>();
  const unsubscribe = access.changes.subscribe(() => {
    for (const [client, id] of sessions) {
      if (!access.isActive(id)) client.close(UNAUTHORIZED_CLOSE_CODE, 'Abgemeldet');
    }
  });
  wss.on('close', unsubscribe);

  const bridge = (client: WebSocket, sessionId: string, url: URL): void => {
    sessions.set(client, sessionId);
    const upstream = workspace.terminal(
      size(url.searchParams.get('cols'), 80),
      size(url.searchParams.get('rows'), 24),
    );
    const pending: string[] = [];
    upstream.on('open', () => {
      for (const message of pending.splice(0)) upstream.send(message);
    });
    upstream.on('message', (data: RawData) => {
      if (client.readyState === client.OPEN) client.send(data, { binary: true });
    });
    upstream.on('close', () => {
      client.close(1000, 'Terminal beendet');
    });
    upstream.on('error', () => {
      client.close(1011, 'Arbeitsplatz nicht erreichbar');
    });
    client.on('message', (raw, isBinary) => {
      if (isBinary || !Buffer.isBuffer(raw)) return;
      let parsed: ReturnType<typeof TerminalInput.safeParse>;
      try {
        parsed = TerminalInput.safeParse(JSON.parse(raw.toString('utf8')));
      } catch {
        return;
      }
      if (!parsed.success) return;
      const message = JSON.stringify(parsed.data);
      if (upstream.readyState === upstream.OPEN) upstream.send(message);
      else if (upstream.readyState === upstream.CONNECTING) pending.push(message);
    });
    client.on('close', () => {
      sessions.delete(client);
      upstream.close();
    });
  };

  return {
    handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
      const session = authenticate(access, request);
      if (!session) {
        socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
        return;
      }
      const url = new URL(request.url ?? '/', 'http://core');
      wss.handleUpgrade(request, socket, head, (client) => {
        bridge(client, session.id, url);
      });
    },
    close(): void {
      wss.close();
      for (const client of sessions.keys()) client.terminate();
    },
  };
}

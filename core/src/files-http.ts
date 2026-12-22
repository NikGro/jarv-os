import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { FILE_DOWNLOAD_PATH } from '@jarvos/schema';
import type { Access } from './access.js';
import { authenticate } from './auth.js';
import { WorkspaceError, type Workspace } from './workspace.js';

/**
 * Lädt eine Datei aus dem Arbeitsplatz herunter. Sie kommt immer als Anhang und ohne
 * erkennbaren Typ an, damit der Browser fremde Inhalte nie im Namen von Jarv-OS ausführt.
 */
export function handleFiles(
  workspace: Workspace,
  access: Access,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  const url = new URL(request.url ?? '/', 'http://jarvos');
  if (url.pathname !== FILE_DOWNLOAD_PATH) return false;
  const fail = (status: number, error: string) => {
    response
      .writeHead(status, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      })
      .end(error);
  };
  if (request.method !== 'GET') {
    fail(405, 'Nur Herunterladen.');
    return true;
  }
  if (!authenticate(access, request)) {
    fail(401, 'Nicht angemeldet.');
    return true;
  }
  const path = url.searchParams.get('path') ?? '';
  const abort = new AbortController();
  response.on('close', () => {
    abort.abort();
  });
  void (async () => {
    try {
      const { body, size } = await workspace.download(path, abort.signal);
      const name = path.split('/').at(-1) ?? 'datei';
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': size,
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      });
      await pipeline(Readable.fromWeb(body), response);
    } catch (error) {
      if (abort.signal.aborted) return;
      if (response.headersSent) response.destroy();
      else if (error instanceof WorkspaceError) fail(404, error.message);
      else {
        console.error('Herunterladen fehlgeschlagen', error);
        fail(500, 'Interner Fehler');
      }
    }
  })();
  return true;
}

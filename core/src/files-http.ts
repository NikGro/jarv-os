import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { FILE_DOWNLOAD_PATH, FILE_UPLOAD_PATH, MOVE_FILE_LIMIT } from '@jarvos/schema';
import type { Access } from './access.js';
import { authenticate } from './auth.js';
import { WorkspaceError, type Workspace } from './workspace.js';

let activeUploads = 0;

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
  if (url.pathname !== FILE_DOWNLOAD_PATH && url.pathname !== FILE_UPLOAD_PATH) return false;
  const fail = (status: number, error: string) => {
    response
      .writeHead(status, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      })
      .end(error);
  };
  if (!authenticate(access, request)) {
    fail(401, 'Nicht angemeldet.');
    return true;
  }
  if (url.pathname === FILE_UPLOAD_PATH) {
    if (request.method !== 'POST') {
      fail(405, 'Nur POST.');
      return true;
    }
    const name = url.searchParams.get('name') ?? '';
    if (
      request.headers['content-type'] !== 'application/octet-stream' ||
      !name.trim() ||
      name.length > 200 ||
      name.startsWith('.') ||
      /[/\\\p{Cc}\p{Cf}]/u.test(name)
    ) {
      fail(400, 'Ungültige Datei.');
      return true;
    }
    const size = Number(request.headers['content-length']);
    if (!Number.isSafeInteger(size) || size <= 0 || size > MOVE_FILE_LIMIT) {
      fail(413, 'Dateigröße ungültig.');
      return true;
    }
    if (activeUploads >= 2) {
      fail(429, 'Bitte später erneut versuchen.');
      return true;
    }
    activeUploads++;
    void (async () => {
      try {
        const chunks: Buffer[] = [];
        let received = 0;
        for await (const part of request) {
          const chunk = part as Buffer;
          received += chunk.length;
          if (received > size) throw new Error();
          chunks.push(chunk);
        }
        if (received !== size || !authenticate(access, request)) throw new Error();
        const path = 'Upload-' + randomUUID() + '/' + name;
        await workspace.store(path, Buffer.concat(chunks));
        response
          .writeHead(201, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          .end(JSON.stringify({ name, path, size }));
      } catch {
        fail(400, 'Upload fehlgeschlagen.');
      } finally {
        activeUploads--;
      }
    })();
    return true;
  }
  if (request.method !== 'GET') {
    fail(405, 'Nur GET.');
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

import { createReadStream, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const compressible = /^(text\/|application\/(json|manifest)|image\/svg)/;
const encoders = {
  br: (data: Buffer) =>
    promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }),
  gzip: (data: Buffer) => promisify(gzip)(data),
};
type Encoding = keyof typeof encoders;

/** Verfahren und Datei → komprimierter Inhalt; die gebaute Web-GUI ändert sich im Betrieb nicht. */
const compressed = new Map<string, Promise<Buffer>>();

function compress(file: string, encoding: Encoding): Promise<Buffer> {
  const key = `${encoding}:${String(statSync(file).mtimeMs)}:${file}`;
  let result = compressed.get(key);
  if (!result) {
    result = readFile(file).then(encoders[encoding]);
    compressed.set(key, result);
  }
  return result;
}

/** Browser bieten Brotli nur über HTTPS an; im Heimnetz ohne HTTPS bleibt gzip. */
function encodingFor(request: IncomingMessage): Encoding | undefined {
  const accepted = (request.headers['accept-encoding'] ?? '').split(/\s*,\s*/);
  return (['br', 'gzip'] as const).find((encoding) => accepted.includes(encoding));
}

/** Findet die Datei zu einer Anfrage, ohne das Verzeichnis zu verlassen. */
function resolveFile(root: string, url: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url, 'http://jarvos').pathname);
  } catch {
    return null;
  }
  const file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) return null;
  try {
    const stat = statSync(file);
    if (stat.isFile()) return file;
    if (stat.isDirectory()) return resolveFile(root, join(path, 'index.html'));
  } catch {
    return null;
  }
  return null;
}

/**
 * Liefert die gebaute Web-GUI aus. Dateien unter `assets/` tragen einen Hash im Namen
 * und dürfen dauerhaft gecacht werden, alles andere wird bei jedem Laden geprüft.
 * Gibt `false` zurück, wenn die Anfrage nicht passt.
 */
export function serveStatic(
  root: string,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const file = resolveFile(normalize(root), request.url ?? '/');
  if (!file) return false;
  const immutable = file.includes(`${sep}assets${sep}`);
  const type = contentTypes[extname(file)] ?? 'application/octet-stream';
  const encoding = compressible.test(type) ? encodingFor(request) : undefined;
  response.writeHead(200, {
    'content-type': type,
    ...(compressible.test(type) ? { vary: 'accept-encoding' } : {}),
    ...(encoding ? { 'content-encoding': encoding } : {}),
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  });
  if (request.method === 'HEAD') {
    response.end();
    return true;
  }
  if (encoding) {
    compress(file, encoding).then(
      (data) => response.end(data),
      (error: unknown) => response.destroy(error as Error),
    );
    return true;
  }
  createReadStream(file).pipe(response);
  return true;
}

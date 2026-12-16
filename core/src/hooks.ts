import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebhookResult } from './proactive.js';

export const HOOKS_PATH = '/hooks';
const MAX_BODY = 64 * 1024;

/** Nimmt einen Webhook-Aufruf an; `key` ist der Schlüssel des Webhooks. */
export type WebhookHandler = (id: string, key: string, payload: string) => WebhookResult;

const statuses: Record<WebhookResult, number> = {
  ok: 202,
  not_found: 404,
  disabled: 409,
  too_soon: 429,
};

async function readText(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Beantwortet `POST /hooks/<id>`. Der Schlüssel kommt als `Authorization: Bearer`,
 * als Kopfzeile `X-Jarvos-Key` oder als `?key=`, damit auch einfache Dienste ihn schicken
 * können. Unbekannte Webhooks und falsche Schlüssel sehen gleich aus.
 */
export function handleHooks(
  handler: WebhookHandler,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  const url = new URL(request.url ?? '/', 'http://jarvos');
  const match = /^\/hooks\/([\w-]{1,100})$/.exec(url.pathname);
  if (!match?.[1]) return false;
  const id = match[1];
  const reply = (status: number) => {
    response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end();
  };
  if (request.method !== 'POST') {
    reply(405);
    return true;
  }
  const key =
    /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ??
    (typeof request.headers['x-jarvos-key'] === 'string'
      ? request.headers['x-jarvos-key']
      : null) ??
    url.searchParams.get('key') ??
    '';
  void readText(request).then(
    (payload) => {
      if (payload === null) reply(413);
      else reply(statuses[handler(id, key, payload)]);
    },
    () => {
      reply(400);
    },
  );
  return true;
}

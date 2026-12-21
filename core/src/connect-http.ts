import type { IncomingMessage, ServerResponse } from 'node:http';
import { GOOGLE_CALLBACK_PATH } from './connectors/connectors.js';

/** Schließt eine Anmeldung ab; wirft mit einer Meldung für die Person, wenn es nicht klappt. */
export type GoogleCallback = (state: string, code: string) => Promise<unknown>;

const page = (title: string, text: string) =>
  `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;text-align:center"><main><h1 style="font-size:1.3rem">${title}</h1><p>${text}</p></main><script>setTimeout(() => window.close(), 1500)</script></body></html>`;

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

/**
 * Beantwortet die Rückleitung von Google nach der Anmeldung. Der Weg ist öffentlich; was ihn
 * schützt, ist der `state`, den nur die begonnene Anmeldung kennt. Die Seite schließt sich
 * selbst, die Oberfläche zeigt die neue Verbindung über den Sync.
 */
export function handleConnect(
  google: GoogleCallback,
  request: IncomingMessage,
  response: ServerResponse,
  mcp?: GoogleCallback,
  gemini?: GoogleCallback,
): boolean {
  const url = new URL(request.url ?? '/', 'http://jarvos');
  const callback =
    url.pathname === GOOGLE_CALLBACK_PATH
      ? google
      : url.pathname === '/connect/mcp'
        ? mcp
        : url.pathname === '/connect/gemini'
          ? gemini
          : undefined;
  if (!callback) return false;
  const reply = (status: number, title: string, text: string) => {
    response
      .writeHead(status, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      })
      .end(page(title, escape(text)));
  };
  const state = url.searchParams.get('state') ?? '';
  const code = url.searchParams.get('code');
  if (!code) {
    reply(
      400,
      'Nicht verbunden',
      'Die Anmeldung wurde abgebrochen. Du kannst dieses Fenster schließen.',
    );
    return true;
  }
  callback(state, code).then(
    () => {
      reply(200, 'Verbunden', 'Das Konto ist verbunden. Dieses Fenster schließt sich gleich.');
    },
    (error: unknown) => {
      reply(400, 'Nicht verbunden', error instanceof Error ? error.message : String(error));
    },
  );
  return true;
}

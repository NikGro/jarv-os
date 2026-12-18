import { vi } from 'vitest';

/** Eine Anfrage, wie der Test sie sieht. */
export interface SeenRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

type Route = (request: SeenRequest) => { status?: number; body: unknown } | undefined;

/**
 * Ersetzt `fetch` für Tests: Jede Anfrage geht an `route`; was sie nicht kennt, antwortet 404.
 * Objekte gehen als JSON zurück, Zeichenketten unverändert.
 */
export function fakeFetch(route: Route): SeenRequest[] {
  const seen: SeenRequest[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const request: SeenRequest = {
      method: init.method ?? 'GET',
      url,
      headers: (init.headers ?? {}) as Record<string, string>,
      body: typeof init.body === 'string' ? init.body : '',
    };
    seen.push(request);
    const answer = route(request) ?? { status: 404, body: 'not found' };
    const body = typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body);
    return Promise.resolve(new Response(body, { status: answer.status ?? 200 }));
  });
  return seen;
}

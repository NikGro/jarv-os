import type { IncomingMessage, ServerResponse } from 'node:http';
import { NEWS_PATH, type News } from '@jarvos/schema';
import { newsPreview } from '@jarvos/sdk';
import type { Access } from './access.js';
import { authenticate } from './auth.js';
import type { Store } from './store.js';

/** So viele Antworten nennt eine Anfrage höchstens, die neuesten. */
const MAX_NEWS = 5;

/**
 * Was Jarv seit dem letzten Nachsehen geschrieben hat; `cursor` merkt sich den Zeitpunkt und
 * welche Antworten da noch entstanden. Ohne ihn gibt es nur den Stand für das nächste Mal.
 */
export function newsSince(store: Store, cursor: string | null, now: Date): News {
  const replies = store.byKind('message').filter(({ data }) => data.role === 'agent');
  const [time = '', pending = ''] = cursor?.split('~') ?? [];
  // Den ersten sichtbaren Textstand behalten, auch über mehrere Hintergrundabrufe.
  // Ältere App-Cursor enthalten nur die ID.
  const known = new Map(
    pending.split(',').map((entry) => {
      const [id, length] = entry.split(':');
      const offset = Number(length);
      return [id, Number.isSafeInteger(offset) && offset > 0 ? offset : 0] as const;
    }),
  );
  const open = replies
    .filter(({ data }) => data.status === 'streaming')
    .map(({ id, data, createdAt }) => {
      const offset = known.get(id) ?? (time && createdAt > time ? 0 : data.text.length);
      return id + ':' + String(offset);
    });
  const messages = cursor
    ? replies
        .filter(({ id, createdAt, updatedAt, data }) => {
          // Beim ersten Abruf nach einem Funkloch kennt das iPhone die laufenden IDs noch nicht.
          if (pending === '*')
            return data.status === 'done' && !data.fileRequestIgnored && updatedAt > time;
          return data.status === 'done' && (createdAt > time || known.has(id));
        })
        .map(({ id, data }) => ({
          id,
          conversationId: data.conversationId,
          text: newsPreview(data, known.get(id)),
        }))
        .filter(({ text }) => text)
        .slice(-MAX_NEWS)
    : [];
  return {
    name: store.byKind('creature')[0]?.data.name ?? 'Jarv',
    messages,
    cursor: `${now.toISOString()}~${open.join(',')}`,
  };
}

/** Darüber fragt die App im Hintergrund, ob es etwas zu melden gibt. */
export function handleNews(
  store: Store,
  access: Access,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  const url = new URL(request.url ?? '/', 'http://jarvos');
  if (url.pathname !== NEWS_PATH || request.method !== 'GET') return false;
  const allowed = authenticate(access, request);
  response.writeHead(allowed ? 200 : 401, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(
    allowed ? JSON.stringify(newsSince(store, url.searchParams.get('cursor'), new Date())) : '{}',
  );
  return true;
}

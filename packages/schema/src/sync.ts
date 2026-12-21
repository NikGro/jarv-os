import { z } from 'zod';
import { Action } from './actions.js';
import type { ClientObjectMap } from './objects.js';
import { RpcMethodSchema, type Topic } from './rpc.js';

/** Eine JSON-Patch-Operation (RFC 6902) auf die ClientObjectMap. */
export type PatchOperation =
  { op: 'add' | 'replace'; path: string; value: unknown } | { op: 'remove'; path: string };

/** Nachrichten vom Client an den Core. */
export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('action'), requestId: z.string().min(1), action: Action }),
  z.object({
    type: z.literal('request'),
    requestId: z.string().min(1),
    method: RpcMethodSchema,
    params: z.unknown(),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

/** Nachrichten vom Core an den Client. */
export type ServerMessage =
  | { type: 'snapshot'; seq: number; objects: ClientObjectMap }
  | { type: 'patch'; seq: number; ops: PatchOperation[] }
  | { type: 'result'; requestId: string; ok: true; id: string }
  | { type: 'result'; requestId: string; ok: false; error: string }
  | { type: 'response'; requestId: string; ok: true; result: unknown }
  | { type: 'response'; requestId: string; ok: false; error: string }
  | { type: 'notify'; topic: Topic };

/** Pfad im JSON-Patch nach RFC 6901 (escapet `~` und `/`). */
export function pointer(...segments: (string | number)[]): string {
  return segments.map((s) => '/' + String(s).replaceAll('~', '~0').replaceAll('/', '~1')).join('');
}

/** Pfadsegmente aus einem JSON-Pointer. */
export function parsePointer(path: string): string[] {
  if (path === '') return [];
  if (!path.startsWith('/')) throw new Error(`Ungültiger Pfad: ${path}`);
  return path
    .slice(1)
    .split('/')
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
}

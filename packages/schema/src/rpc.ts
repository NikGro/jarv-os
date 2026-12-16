import { z } from 'zod';
import { Channel, ObjectId } from './objects.js';

/** Die festen Wissensbereiche, die in jedem Gespräch mitgeladen werden. */
export const Pillar = z.enum(['character', 'user']);
export type Pillar = z.infer<typeof Pillar>;

/** Ein Eintrag im Journal, der Chronik über alle Kanäle. */
export interface JournalEntry {
  id: number;
  at: string;
  channel: Channel;
  /** Worum der Nutzer gebeten hat, gekürzt. */
  request: string;
  /** Was der Agent geantwortet hat, gekürzt. */
  response: string;
}

export interface NotebookEntry {
  path: string;
  type: 'file' | 'folder';
}

export interface NotebookMatch {
  path: string;
  line: number;
  text: string;
}

const NotebookPath = z.string().min(1).max(500);

/**
 * Anfragen, die keine Objekte verändern: Gedächtnis lesen und pflegen, Läufe steuern.
 * Jede Methode hat ein Schema für ihre Parameter; die Ergebnistypen stehen in `RpcResults`.
 */
export const rpcMethods = {
  'memory.read': z.object({ pillar: Pillar }),
  'memory.write': z.object({ pillar: Pillar, content: z.string() }),
  'journal.list': z.object({
    /** Nur Einträge vor dieser Kennung (zum Nachladen älterer Einträge). */
    before: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(200).default(50),
  }),
  'journal.search': z.object({ query: z.string().max(500) }),
  'notebook.list': z.object({}),
  'notebook.read': z.object({ path: NotebookPath }),
  'notebook.write': z.object({ path: NotebookPath, content: z.string().max(1_000_000) }),
  'notebook.delete': z.object({ path: NotebookPath }),
  'notebook.search': z.object({ query: z.string().max(500) }),
  'chat.stop': z.object({ conversationId: ObjectId }),
  'chat.retry': z.object({ messageId: ObjectId }),
} as const;

export type RpcMethod = keyof typeof rpcMethods;
export type RpcParams<M extends RpcMethod> = z.input<(typeof rpcMethods)[M]>;

export interface RpcResults {
  'memory.read': { content: string; limit: number };
  'memory.write': null;
  'journal.list': JournalEntry[];
  'journal.search': JournalEntry[];
  'notebook.list': NotebookEntry[];
  'notebook.read': string;
  'notebook.write': null;
  'notebook.delete': null;
  'notebook.search': NotebookMatch[];
  'chat.stop': null;
  'chat.retry': null;
}

export const RpcMethodSchema = z.enum(Object.keys(rpcMethods) as [RpcMethod, ...RpcMethod[]]);

/** Bereiche außerhalb der Objekte, deren Änderung der Core allen Clients meldet. */
export const Topic = z.enum(['memory', 'journal', 'notebook']);
export type Topic = z.infer<typeof Topic>;

import { z } from 'zod';
import { ObjectId, ObjectKindSchema } from './objects.js';

/** Aktionen sind der einzige Weg, Objekte zu verändern, für Clients wie für den Agenten. */
export const Action = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('object.create'),
    kind: ObjectKindSchema,
    data: z.unknown(),
  }),
  z.object({
    type: z.literal('object.update'),
    id: ObjectId,
    /** Felder, die überschrieben werden. */
    changes: z.record(z.string(), z.unknown()),
    /** Optional: erwartete Revision, um Konflikte zu erkennen. */
    rev: z.number().int().nonnegative().optional(),
  }),
  /** Löscht ein Objekt; ein Gespräch nimmt seine Nachrichten mit. */
  z.object({
    type: z.literal('object.delete'),
    id: ObjectId,
  }),
]);
export type Action = z.infer<typeof Action>;

/** Wer eine Aktion ausgelöst hat. Landet im Event-Log. */
export const Actor = z.enum(['user', 'agent', 'system']);
export type Actor = z.infer<typeof Actor>;

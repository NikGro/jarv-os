import { z } from 'zod';

/**
 * Zustand des Betriebssystems, wie es ihn dem Core hinlegt. `available` ist die neueste Version,
 * wenn sie noch nicht läuft; `notes` sagt, was sie bringt.
 */
export const SystemStatus = z.object({
  version: z.string().min(1),
  available: z.string().min(1).nullable(),
  notes: z.string(),
  state: z.enum(['idle', 'checking', 'installing', 'failed']),
  checkedAt: z.iso.datetime().nullable(),
});
export type SystemStatus = z.infer<typeof SystemStatus>;

/** Was der Core beim Betriebssystem in Auftrag geben kann. */
export const SystemRequest = z.enum(['check', 'install']);
export type SystemRequest = z.infer<typeof SystemRequest>;

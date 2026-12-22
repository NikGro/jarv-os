import { z } from 'zod';

/**
 * Zustand des Betriebssystems, wie es ihn dem Core hinlegt. `available` ist die neueste Version,
 * wenn sie noch nicht läuft; `notes` sagt, was sie bringt, `ready`, ob sie schon geladen ist.
 * `progress` (0 bis 1) und `remainingSeconds` gibt es nur, solange geladen wird.
 */
export const SystemStatus = z.object({
  version: z.string().min(1),
  available: z.string().min(1).nullable(),
  notes: z.string(),
  state: z.enum(['idle', 'checking', 'loading', 'installing', 'restarting', 'failed']),
  ready: z.boolean(),
  progress: z.number().min(0).max(1).nullable(),
  remainingSeconds: z.number().min(0).nullable(),
  checkedAt: z.iso.datetime().nullable(),
});
export type SystemStatus = z.infer<typeof SystemStatus>;

/** Was der Core beim Betriebssystem in Auftrag geben kann. */
export const SystemRequest = z.enum(['check', 'load', 'install']);
export type SystemRequest = z.infer<typeof SystemRequest>;

import { z } from 'zod';

/** Rechnername oder Adresse; beginnt nie wie eine Option von `ssh`. */
export const SshHost = z
  .string()
  .max(255)
  .regex(/^[a-z0-9:][\w.:-]*$/i);

const SshPath = z.string().min(1).max(1000);

/** Was der Core dem Arbeitsplatz für eine SSH-Verbindung mitgibt. */
export const SshRequest = z.object({
  host: SshHost,
  port: z.number().int().min(1).max(65535),
  user: z.string().regex(/^[a-z0-9_][\w.-]*\$?$/i),
  /** Passwort oder privater Schlüssel; ohne gelten die Schlüssel im Zuhause. */
  secret: z.string().max(16_000).nullable(),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('run'), command: z.string().min(1).max(20_000) }),
    /** `local` liegt im Zuhause des Arbeitsplatzes, `remote` auf dem anderen Rechner. */
    z.object({ type: z.literal('upload'), local: SshPath, remote: SshPath }),
    z.object({ type: z.literal('download'), remote: SshPath, local: SshPath }),
  ]),
  timeoutMs: z.number().int().positive(),
});
export type SshRequest = z.infer<typeof SshRequest>;

/** Die Schlüssel, mit denen sich ein Rechner ausweist. */
export interface SshHostKey {
  /** Zeilen für `known_hosts`. */
  lines: string;
  fingerprint: string;
}

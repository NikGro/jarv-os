import { z } from 'zod';

const VaultName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^{}]+$/, 'Geschweifte Klammern gehen im Namen nicht.');

/** Ein Eintrag im Tresor ohne das Geheimnis selbst, so wie Oberfläche und Agent ihn sehen. */
export interface VaultEntry {
  id: string;
  name: string;
  username: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  /** Wann der Agent den Eintrag zuletzt benutzt hat, wofür, die jüngste Nutzung zuerst. */
  uses: { at: string; purpose: string }[];
}

/** Anlegen oder ändern; ohne `secret` bleibt beim Ändern das bisherige Passwort. */
export const VaultInput = z.object({
  id: z.string().min(1).max(100).optional(),
  name: VaultName,
  username: z.string().trim().max(200).default(''),
  note: z.string().trim().max(1000).default(''),
  secret: z.string().min(1).max(4000).optional(),
});
export type VaultInput = z.input<typeof VaultInput>;

/** Name einer Umgebungsvariablen, unter der ein Befehl ein Passwort bekommt. */
export const SecretEnvName = z.string().regex(/^[A-Z_][A-Z0-9_]{0,63}$/);

/** Wie lange eine Bitte um ein Passwort im Chat offen bleibt. */
export const SECRET_REQUEST_TIMEOUT_MS = 15 * 60_000;

/** Offen, gespeichert, abgelehnt oder ohne Antwort abgelaufen. */
export const SecretRequestState = z.enum(['pending', 'saved', 'declined', 'expired']);
export type SecretRequestState = z.infer<typeof SecretRequestState>;

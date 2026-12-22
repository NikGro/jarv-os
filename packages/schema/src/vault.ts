import { z } from 'zod';

const VaultName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^{}]+$/, 'Geschweifte Klammern gehen im Namen nicht.');

/**
 * Beschriftung eines Feldes. `username` und `password` zeigt die Oberfläche übersetzt, alles
 * andere wörtlich, z. B. „Client-ID“.
 */
const FieldLabel = z.string().trim().min(1).max(60);

/** Ein Feld, um das der Agent bittet; `secret` maskiert die Eingabe und verschlüsselt den Wert. */
export const VaultFieldRequest = z.object({
  label: FieldLabel,
  secret: z.boolean().default(true),
  /** Vorbelegung eines offenen Feldes, etwa der bekannte Benutzername. */
  value: z.string().trim().max(200).default(''),
});
export type VaultFieldRequest = z.infer<typeof VaultFieldRequest>;

/** Ein gespeichertes Feld; ein Geheimnis trägt hier nie seinen Wert. */
export interface VaultField {
  label: string;
  secret: boolean;
  value: string;
}

export const VAULT_FIELD_LIMIT = 6;

/** Ein Eintrag im Tresor ohne die Geheimnisse selbst, so wie Oberfläche und Agent ihn sehen. */
export interface VaultEntry {
  id: string;
  name: string;
  fields: VaultField[];
  note: string;
  createdAt: string;
  updatedAt: string;
  /** Wann der Agent den Eintrag zuletzt benutzt hat, wofür, die jüngste Nutzung zuerst. */
  uses: { at: string; purpose: string }[];
}

/** Anlegen oder ändern; ein geheimes Feld ohne `value` behält beim Ändern seinen Wert. */
export const VaultInput = z.object({
  id: z.string().min(1).max(100).optional(),
  name: VaultName,
  note: z.string().trim().max(1000).default(''),
  fields: z
    .array(
      z.object({ label: FieldLabel, secret: z.boolean(), value: z.string().max(8000).default('') }),
    )
    .min(1)
    .max(VAULT_FIELD_LIMIT),
});
export type VaultInput = z.input<typeof VaultInput>;

/** Name einer Umgebungsvariablen, unter der ein Befehl ein Passwort bekommt. */
export const SecretEnvName = z.string().regex(/^[A-Z_][A-Z0-9_]{0,63}$/);

/** Wie lange eine Bitte um ein Passwort im Chat offen bleibt. */
export const SECRET_REQUEST_TIMEOUT_MS = 15 * 60_000;

/** Offen, gespeichert, abgelehnt oder ohne Antwort abgelaufen. */
export const SecretRequestState = z.enum(['pending', 'saved', 'declined', 'expired']);
export type SecretRequestState = z.infer<typeof SecretRequestState>;

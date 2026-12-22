import { SecretEnvName, VAULT_FIELD_LIMIT } from '@jarvos/schema';
import { z } from 'zod';
import type { Vault } from '../vault.js';
import { defineTool, type AgentTool, type RunContext } from './provider.js';

const NO_PERSON = 'The vault belongs to one person; use it only in a personal conversation.';

/**
 * Werkzeuge für den Passwort-Tresor. Der Agent sieht Namen und offene Felder;
 * Geheimnisse reichen Befehle, Hintergrundprozesse und der Browser weiter, ohne sie ihm zu zeigen.
 */
export function createVaultTools(vault: Vault): AgentTool[] {
  return [
    defineTool({
      name: 'list_vault',
      description:
        'List the entries in the user\'s vault: name, note and fields. Values of secret fields are never shown. Use the entry name (its first secret) or "name/label" (one field) with the secrets of run_command or start_background_process, or with browser_type\'s secret.',
      input: {},
      run: (_args, context) => {
        const owner = context.person;
        if (!owner) return NO_PERSON;
        const entries = vault.list(owner).map(({ name, note, fields }) => ({ name, note, fields }));
        return entries.length ? JSON.stringify(entries) : 'The vault is empty.';
      },
    }),
    defineTool({
      name: 'request_secret',
      description:
        'Ask the user for credentials you need. They see a form with exactly the fields you list; what they type goes straight into the vault under this name and never into the chat. Waits for the answer. Never ask for passwords in plain chat. Ask only for what the service needs: username and password for a login, just one field for a password, API key or token, several fields for things like client ID and client secret.',
      input: {
        name: z.string().trim().min(1).max(80).describe('Vault name, e.g. the service'),
        fields: z
          .array(
            z.object({
              label: z
                .string()
                .trim()
                .min(1)
                .max(60)
                .describe(
                  'Use "username" and "password" for a normal login (shown translated); otherwise what the service calls it, in the user\'s language, e.g. "API key"',
                ),
              secret: z.boolean().default(true).describe('false for a username, ID or address'),
              value: z
                .string()
                .max(200)
                .default('')
                .describe('Prefill for a field that is not secret'),
            }),
          )
          .min(1)
          .max(VAULT_FIELD_LIMIT),
        reason: z.string().trim().max(500).describe('One sentence: what you need it for'),
      },
      run: async ({ name, fields, reason }, context) => {
        const owner = context.person;
        if (!owner) return NO_PERSON;
        const state = await vault.request({
          owner,
          conversationId: context.conversationId,
          name,
          fields,
          reason,
          attach: (id) => {
            context.attach(id);
          },
          signal: context.signal,
        });
        if (state === 'saved') return `Saved as "${name}" in the vault.`;
        if (state === 'declined') return 'The user declined. Do not ask again for now.';
        return 'Nobody answered in time.';
      },
    }),
    defineTool({
      name: 'save_secret',
      description:
        'Save a password the user wrote into the chat themselves into the vault; Jarv-OS then replaces it in the chat history with a reference. Afterwards suggest they also delete it wherever else they sent it. Prefer request_secret.',
      input: {
        name: z.string().trim().min(1).max(80),
        username: z.string().trim().max(200).optional(),
        label: z.string().trim().min(1).max(60).default('password').describe('What it is'),
        secret: z.string().min(1).max(4000),
        note: z.string().trim().max(1000).optional(),
      },
      run: ({ name, username, label, secret, note }, context) => {
        const owner = context.person;
        if (!owner) return NO_PERSON;
        const existing = vault.list(owner).find((e) => e.name.toLowerCase() === name.toLowerCase());
        vault.save(owner, {
          ...(existing ? { id: existing.id } : {}),
          name,
          note: note ?? existing?.note ?? '',
          fields: [
            ...(username ? [{ label: 'username', secret: false, value: username }] : []),
            { label, secret: true, value: secret },
            ...(existing?.fields ?? []).filter(
              (field) => field.label !== label && !(username && field.label === 'username'),
            ),
          ],
        });
        vault.scrub(context.conversationId, secret, name);
        return `Saved as "${name}" and replaced in the chat history.`;
      },
    }),
  ];
}

/** Wie `run_command` Passwörter aus dem Tresor anfordert: Variablenname → Eintrag. */
export const SecretsInput = z
  .record(SecretEnvName, z.string().min(1).max(141))
  .optional()
  .describe(
    'Passwords from the vault as environment variables, e.g. {"NAS_PASSWORD": "NAS"} for the first secret of an entry or {"CLIENT_ID": "Spotify/Client ID"} for one field; refer to them as "$NAS_PASSWORD" in the command. Their values are hidden in the output.',
  );

/** Holt die angeforderten Passwörter; die Nutzung wird mit dem Befehl vermerkt. */
export function resolveSecrets(
  vault: Vault,
  context: RunContext,
  secrets: Record<string, string> | undefined,
  purpose: string,
): Record<string, string> {
  if (!secrets || !Object.keys(secrets).length) return {};
  const owner = context.person;
  if (!owner) throw new Error(NO_PERSON);
  return Object.fromEntries(
    Object.entries(secrets).map(([env, name]) => [env, vault.use(owner, name, purpose)]),
  );
}

import { SecretEnvName } from '@jarvos/schema';
import { z } from 'zod';
import type { Vault } from '../vault.js';
import { defineTool, type AgentTool, type RunContext } from './provider.js';

const NO_PERSON = 'The vault belongs to one person; use it only in a personal conversation.';

/**
 * Werkzeuge für den Passwort-Tresor. Der Agent sieht nur Namen und Benutzernamen;
 * Passwörter reichen Befehle, Hintergrundprozesse und der Browser weiter, ohne sie ihm zu zeigen.
 */
export function createVaultTools(vault: Vault): AgentTool[] {
  return [
    defineTool({
      name: 'list_vault',
      description:
        "List the entries in the user's password vault: name, username and note, never the password. Use a name with the secrets of run_command or start_background_process, or with browser_type's secret.",
      input: {},
      run: (_args, context) => {
        const owner = context.person;
        if (!owner) return NO_PERSON;
        const entries = vault
          .list(owner)
          .map(({ name, username, note }) => ({ name, username, note }));
        return entries.length ? JSON.stringify(entries) : 'The vault is empty.';
      },
    }),
    defineTool({
      name: 'request_secret',
      description:
        'Ask the user for a password or API key you need. They see a masked field under your reply; what they type goes straight into the vault under this name and never into the chat. Waits for the answer. Never ask for passwords in plain chat.',
      input: {
        name: z.string().trim().min(1).max(80).describe('Vault name, e.g. the service'),
        username: z.string().trim().max(200).optional(),
        reason: z.string().trim().max(500).describe('One sentence: what you need it for'),
      },
      run: async ({ name, username, reason }, context) => {
        const owner = context.person;
        if (!owner) return NO_PERSON;
        const state = await vault.request({
          owner,
          conversationId: context.conversationId,
          name,
          username: username ?? '',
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
        secret: z.string().min(1).max(4000),
        note: z.string().trim().max(1000).optional(),
      },
      run: ({ name, username, secret, note }, context) => {
        const owner = context.person;
        if (!owner) return NO_PERSON;
        const existing = vault.list(owner).find((e) => e.name.toLowerCase() === name.toLowerCase());
        vault.save(owner, {
          ...(existing ? { id: existing.id } : {}),
          name,
          username: username ?? existing?.username ?? '',
          note: note ?? existing?.note ?? '',
          secret,
        });
        vault.scrub(context.conversationId, secret, name);
        return `Saved as "${name}" and replaced in the chat history.`;
      },
    }),
  ];
}

/** Wie `run_command` Passwörter aus dem Tresor anfordert: Variablenname → Eintrag. */
export const SecretsInput = z
  .record(SecretEnvName, z.string().min(1).max(80))
  .optional()
  .describe(
    'Passwords from the vault as environment variables, e.g. {"NAS_PASSWORD": "NAS"}; refer to them as "$NAS_PASSWORD" in the command. Their values are hidden in the output.',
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

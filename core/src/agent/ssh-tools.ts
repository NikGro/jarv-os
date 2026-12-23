import { SshHost, SshRequest, type ApprovalRisk, type CommandResult } from '@jarvos/schema';
import { z } from 'zod';
import type { Approvals } from '../approvals.js';
import type { Vault } from '../vault.js';
import type { Workspace } from '../workspace.js';
import { approve } from './approve.js';
import { defineTool, type AgentTool } from './provider.js';
import { formatCommandResult } from './workspace-tools.js';

/**
 * Stellt einen privaten Schlüssel wieder so her, wie `ssh` ihn liest: Beim Einfügen in ein
 * einzeiliges Feld gehen die Zeilenumbrüche verloren. Passwörter bleiben, wie sie sind.
 */
export function restoreKey(secret: string): string {
  const match = /^\s*(-----BEGIN [A-Z0-9 ]+-----)([\s\S]+?)(-----END [A-Z0-9 ]+-----)\s*$/.exec(
    secret,
  );
  if (!match) return secret;
  const [, begin = '', body = '', end = ''] = match;
  const lines = body.replace(/\s+/g, '').match(/.{1,70}/g) ?? [];
  return [begin, ...lines, end, ''].join('\n');
}

/** Was `ssh` über den Rechner sagt, wenn es die Verbindung ablehnt. */
function hostProblem({ exitCode, stderr }: CommandResult): ApprovalRisk | null {
  if (exitCode === 0 || !stderr.includes('Host key verification failed')) return null;
  return stderr.includes('HOST IDENTIFICATION HAS CHANGED') ? 'ssh_host_changed' : 'ssh_host';
}

/**
 * Arbeiten auf anderen Rechnern. Zugangsdaten kommen aus dem Tresor und stehen weder im Chat
 * noch im Terminal. Einen unbekannten Rechner bestätigt die Person einmal; weist er sich später
 * anders aus, fragt Jarv-OS erneut. Gefährliche Befehle brauchen dieselbe Freigabe wie im
 * Arbeitsplatz.
 */
export function createSshTools(
  workspace: Workspace,
  approvals: Approvals,
  vault: Vault,
): AgentTool[] {
  return [
    defineTool({
      name: 'ssh',
      description:
        'Work on another computer over SSH: run a command there, or copy a file or folder to or from it. Give exactly one of command, upload or download. Credentials come from the vault (password or private key); without one, the keys in your ~/.ssh are used. The user confirms an unknown computer once. Prefer this over ssh or scp in run_command.',
      input: {
        host: SshHost,
        user: SshRequest.shape.user,
        port: z.number().int().min(1).max(65535).default(22),
        credential: z
          .string()
          .max(141)
          .optional()
          .describe('Vault entry, or "entry/label" for one of its fields'),
        command: z.string().min(1).max(20_000).optional(),
        upload: z
          .object({ from: z.string().min(1).max(1000), to: z.string().min(1).max(1000) })
          .optional()
          .describe('from: relative to your home, to: path on the other computer'),
        download: z
          .object({ from: z.string().min(1).max(1000), to: z.string().min(1).max(1000) })
          .optional()
          .describe('from: path on the other computer, to: relative to your home'),
        timeoutSeconds: z.number().int().min(1).max(1800).default(120),
      },
      run: async (
        { host, user, port, credential, command, upload, download, timeoutSeconds },
        context,
      ) => {
        if ([command, upload, download].filter((value) => value !== undefined).length !== 1)
          return 'Give exactly one of command, upload or download.';
        const action: SshRequest['action'] = upload
          ? { type: 'upload', local: upload.from, remote: upload.to }
          : download
            ? { type: 'download', remote: download.from, local: download.to }
            : { type: 'run', command: command ?? '' };
        const target = `${user}@${host}${port === 22 ? '' : `:${String(port)}`}`;
        const line =
          action.type === 'run'
            ? `ssh ${target} ${action.command}`
            : action.type === 'upload'
              ? `scp ${action.local} ${target}:${action.remote}`
              : `scp ${target}:${action.remote} ${action.local}`;
        const refusal = await approve(approvals, line, context);
        if (refusal) return refusal;

        const request: SshRequest = {
          host,
          port,
          user,
          secret: credential ? restoreKey(vault.use(credential, line)) : null,
          action,
          timeoutMs: timeoutSeconds * 1000,
        };
        let result = await workspace.ssh(request, line);
        const problem = hostProblem(result);
        if (problem) {
          const key = await workspace.scanHost(host, port);
          if (!key) return `${host} does not answer on port ${String(port)}.`;
          const declined = await approve(
            approvals,
            `${host}:${String(port)}\n${key.fingerprint}`,
            context,
            problem,
          );
          if (declined) return declined;
          await workspace.trustHost(host, port, key.lines);
          result = await workspace.ssh(request, line);
        }
        return formatCommandResult(result);
      },
    }),
  ];
}

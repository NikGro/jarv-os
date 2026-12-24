import { ProgramName, ProgramPurpose, ProgramSource, type CommandResult } from '@jarvos/schema';
import { z } from 'zod';
import type { Approvals } from '../approvals.js';
import type { Jobs } from '../jobs.js';
import type { Store } from '../store.js';
import type { Vault } from '../vault.js';
import { installCommand, type Workspace } from '../workspace.js';
import { approve } from './approve.js';
import { excerpt, OffsetInput } from './excerpt.js';
import { defineTool, type AgentTool } from './provider.js';
import { resolveSecrets, SecretsInput } from './vault-tools.js';

/** Fasst das Ergebnis eines Befehls so zusammen, wie das Modell es lesen soll. */
export function formatCommandResult(result: CommandResult): string {
  const parts = [
    result.timedOut
      ? `Timed out after ${String(result.durationMs)} ms.`
      : `Exit code ${String(result.exitCode)}.`,
  ];
  if (result.stdout) parts.push(`stdout:\n${result.stdout}`);
  if (result.stderr) parts.push(`stderr:\n${result.stderr}`);
  if (result.truncated) parts.push('(Output was truncated.)');
  return parts.join('\n');
}

/**
 * Werkzeuge für den Arbeitsplatz: Shell, Hintergrundprozesse und Dateien in einem eigenen
 * Linux-Container. Was dort passiert, betrifft nur den Arbeitsplatz, nie den Core. Befehle
 * laufen erst nach der Freigabe, die der eingestellte Modus verlangt; Passwörter aus dem
 * Tresor bekommen sie als Umgebungsvariablen.
 */
export function createWorkspaceTools(
  store: Store,
  workspace: Workspace,
  approvals: Approvals,
  jobs: Jobs,
  vault: Vault,
): AgentTool[] {
  return [
    defineTool({
      name: 'run_command',
      description:
        'Run a shell command (bash) in your workspace, your own Debian Linux computer with your home folder. Use it for scripts, downloads, data processing, git and anything a terminal is good for. Commands run non-interactively as user jarv; sudo works. Output is limited to 64 KB per stream.',
      input: {
        command: z.string().min(1),
        cwd: z.string().optional().describe('Folder relative to your home'),
        timeoutSeconds: z.number().int().min(1).max(1800).optional().describe('Default 120'),
        secrets: SecretsInput,
      },
      run: async ({ command, cwd, timeoutSeconds, secrets }, context) =>
        (await approve(approvals, command, context)) ??
        formatCommandResult(
          await workspace.exec(command, {
            ...(cwd ? { cwd } : {}),
            ...(timeoutSeconds ? { timeoutMs: timeoutSeconds * 1000 } : {}),
            secrets: resolveSecrets(vault, secrets, command),
          }),
        ),
    }),
    defineTool({
      name: 'install_program',
      description:
        'Install a program into your workspace from Debian (apt), PyPI (pip) or npm, and note what it is for. It survives restarts and updates; the user sees it with its purpose under Skills & Tools → Tools. Prefer apt. If it is already there, only the purpose changes.',
      input: {
        source: ProgramSource,
        name: ProgramName,
        purpose: ProgramPurpose.describe("One short sentence in the user's language"),
      },
      run: async ({ source, name, purpose }, context) => {
        const present = (await workspace.programs()).installed.some(
          (program) => program.source === source && program.name === name && program.version,
        );
        if (!present) {
          const refusal = await approve(approvals, installCommand(source, name), context);
          if (refusal) return refusal;
          const result = await workspace.installProgram(source, name);
          if (result.exitCode !== 0) return formatCommandResult(result);
        }
        await workspace.describeProgram(source, name, purpose);
        return present ? `Updated the purpose of ${name}.` : `Installed ${name}.`;
      },
    }),
    defineTool({
      name: 'start_background_process',
      description:
        'Start a long-running shell command (bash) in your workspace in the background, e.g. a build, a download or a server. You can keep talking meanwhile; the user sees it under "In the background". When it ends, you are woken in this conversation with its exit code and last output lines.',
      input: {
        title: z.string().trim().min(1).max(200).describe('Short name the user sees'),
        command: z.string().min(1).max(2000),
        secrets: SecretsInput,
      },
      run: async ({ title, command, secrets }, context) => {
        const refusal = await approve(approvals, command, context);
        if (refusal) return refusal;
        const job = jobs.startProcess(
          context.conversationId,
          title,
          command,
          resolveSecrets(vault, secrets, command),
        );
        return `Started background process ${job.id}.`;
      },
    }),
    defineTool({
      name: 'stop_background_process',
      description: 'Stop one of your running background processes.',
      input: { id: z.string() },
      run: ({ id }) => {
        jobs.stop(id);
        return `Stopped ${id}.`;
      },
    }),
    defineTool({
      name: 'list_files',
      description: 'List files and folders in your workspace home.',
      input: { path: z.string().optional().describe('Folder relative to your home') },
      run: async ({ path }) => JSON.stringify(await workspace.list(path ?? '')),
    }),
    defineTool({
      name: 'read_file',
      description: 'Read a text file from your workspace home (up to 1 MB), long ones in parts.',
      input: { path: z.string().describe('Relative to your home'), offset: OffsetInput },
      run: async ({ path, offset }) => {
        const file = await workspace.read(path);
        if (file.binary) return `${path} is a binary file (${String(file.size)} bytes).`;
        if (file.tooLarge)
          return `${path} is too large (${String(file.size)} bytes); use run_command.`;
        return excerpt(file.content ?? '', offset);
      },
    }),
    defineTool({
      name: 'write_file',
      description:
        'Create or overwrite a text file in your workspace home; missing folders are created. The user sees these files in the Workspace view.',
      input: { path: z.string().describe('Relative to your home'), content: z.string() },
      run: async ({ path, content }) => {
        await workspace.write(path, content);
        return `Saved ${path}`;
      },
    }),
    defineTool({
      name: 'share_file',
      description:
        'Offer the user a file from your workspace home for download. It appears in the chat as a card with a download button, at this point of your reply. Use it whenever the user wants to have a file (documents, images, archives, exports), instead of pasting its content or naming its path. Pack folders into an archive first.',
      input: { path: z.string().min(1).max(1000).describe('Relative to your home') },
      run: async ({ path }, context) => {
        const { path: file, size } = await workspace.read(path);
        const name = file.split('/').at(-1) ?? file;
        const { id } = store.dispatch(
          {
            type: 'object.create',
            kind: 'file',
            data: { conversationId: context.conversationId, path: file, name, size },
          },
          'agent',
        );
        context.attach(id);
        return `The user sees ${name} with a download button.`;
      },
    }),
  ];
}

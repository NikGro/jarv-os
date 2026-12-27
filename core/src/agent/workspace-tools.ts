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
        'Run noninteractive bash in your Debian workspace as jarv (sudo available). Output limited to 64 KB per stream.',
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
        'Persistently install via apt (preferred), pip or npm. State its purpose for Skills & Tools → Tools. For existing installs only the purpose changes.',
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
        'Run background bash while chatting. Visible under "In the background". Completion wakes this chat with exit code and last output lines.',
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
      description: 'Write or replace text in workspace home, creating parent directories.',
      input: { path: z.string().describe('Relative to your home'), content: z.string() },
      run: async ({ path, content }) => {
        await workspace.write(path, content);
        return `Saved ${path}`;
      },
    }),
    defineTool({
      name: 'request_file',
      description:
        'Show an upload card in the user language. Await the path in a later message. Never request credentials.',
      input: { label: z.string().trim().min(1).max(240) },
      run: ({ label }, context) => {
        if (!context.requestFile) return 'File requests require an interactive chat.';
        context.requestFile(label);
        return 'File picker displayed. Wait for the user to attach a file.';
      },
    }),
    defineTool({
      name: 'share_file',
      description:
        'Share a workspace home file as a download card here instead of pasting content or paths. Archive folders first.',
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

import { createHash } from 'node:crypto';
import type { AgentTool } from './provider.js';

const digest = (content: string) => createHash('sha256').update(content).digest('hex');

/** Evidence comes from completed calls, independently of the worker's self-assessment.
 * Never include raw commands, file contents or tool arguments in the review. */
export class TaskEvidence {
  readonly #files = new Map<string, string>();
  readonly #commands: string[] = [];
  track(tool: AgentTool): AgentTool {
    if (tool.name !== 'run_command' && tool.name !== 'write_file') return tool;
    return {
      ...tool,
      run: async (args, ctx) => {
        const text = await tool.run(args, ctx);
        if (
          tool.name === 'write_file' &&
          typeof args.path === 'string' &&
          typeof args.content === 'string'
        ) {
          this.#files.set(args.path, digest(args.content));
        }
        if (tool.name === 'run_command') {
          const status = text.match(/^(Exit code -?\d+|Timed out after \d+ ms)\.(?:\n|$)/)?.[1];
          this.#commands.push(status ?? 'Not verified');
        }
        return text;
      },
    };
  }
  async verify(read: (path: string) => Promise<string | undefined>, signal: AbortSignal) {
    let verified = 0;
    for (const [path, expected] of this.#files) {
      signal.throwIfAborted();
      const actual = await read(path).catch(() => undefined);
      if (actual !== undefined && digest(actual) === expected) verified++;
    }
    return { writes: this.#files.size, verified, commands: this.#commands.slice(-20) };
  }
}

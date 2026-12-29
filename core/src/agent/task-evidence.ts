import { createHash } from 'node:crypto';
import type { AgentTool } from './provider.js';

const digest = (content: string) => createHash('sha256').update(content).digest('hex');

// Everything except explicitly read-only tools may have changed the world even if a call threw.
const reads = new Set([
  'read_file',
  'list_files',
  'read_skill',
  'search_history',
  'list_vault',
  'list_decisions',
  'read_system',
]);

/** Evidence comes from completed calls, independently of the worker's self-assessment.
 * Never include raw commands, file contents or tool arguments in the review. */
export class TaskEvidence {
  readonly #files = new Map<string, string>();
  readonly #commands: string[] = [];
  readonly #calls = new Set<string>();
  readonly #stdout: string[] = [];
  readonly #seen = new Set<string>();
  readonly #previous: Set<string>;

  constructor(previous: string[] = []) {
    this.#previous = new Set(previous);
  }

  // Local comparison only. Never forward hashes, arguments or output to the reviewer.
  get fingerprints() {
    return [...this.#seen].slice(-24);
  }

  get unchanged() {
    return this.#seen.size > 0 && [...this.#seen].every((key) => this.#previous.has(key));
  }

  get mayHaveActed() {
    return [...this.#calls].some((name) => !reads.has(name));
  }

  // Only confirm short quotations already included in the report. Raw output stays local.
  #matches(report: string) {
    return [...report.matchAll(/⟦([^⟦⟧\r\n]{3,160})⟧/gu)].slice(0, 12).map(([_, quote], index) => ({
      index: index + 1,
      inStdout: Boolean(quote?.trim() && this.#stdout.some((text) => text.includes(quote))),
    }));
  }

  track(tool: AgentTool): AgentTool {
    return {
      ...tool,
      run: async (args, ctx) => {
        ctx.signal.throwIfAborted();
        this.#calls.add(tool.name);
        const text = await tool.run(args, ctx);
        if (
          tool.name === 'write_file' &&
          typeof args.path === 'string' &&
          typeof args.content === 'string'
        ) {
          this.#files.set(args.path, digest(args.content));
        }
        if (tool.name === 'run_command' || tool.name === 'ssh') {
          const status = text.match(/^(Exit code -?\d+|Timed out after \d+ ms)\.(?:\n|$)/)?.[1];
          this.#commands.push(status ?? 'Not verified');
          if (status === 'Exit code 0') {
            const output = text.match(/^Exit code 0\.\nstdout:\n([\s\S]*?)(?:\nstderr:\n|$)/)?.[1];
            if (output) {
              this.#stdout.push(output.slice(0, 65536));
              if (this.#stdout.length > 20) this.#stdout.shift();
            }
          }
        }
        const key = digest(JSON.stringify([tool.name, args, text]));
        const repeated = this.#seen.has(key) || this.#previous.has(key);
        this.#seen.add(key);
        if (
          repeated &&
          (reads.has(tool.name) || tool.name === 'run_command' || tool.name === 'ssh')
        )
          return (
            text +
            '\n[Jarv-OS] Same call and result again. No new evidence. Check the execution environment, alternate authorized tools or a different observable now. Never repeat an effect.'
          );
        return text;
      },
    };
  }
  async verify(
    read: (path: string) => Promise<string | undefined>,
    signal: AbortSignal,
    report = '',
  ) {
    let verified = 0;
    for (const [path, expected] of this.#files) {
      signal.throwIfAborted();
      const actual = await read(path).catch(() => undefined);
      if (actual !== undefined && digest(actual) === expected) verified++;
    }
    return {
      tools: [...this.#calls],
      quotes: this.#matches(report),
      writes: this.#files.size,
      verified,
      commands: this.#commands.slice(-20),
    };
  }
}

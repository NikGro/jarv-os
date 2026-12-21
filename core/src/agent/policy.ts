import type { Approvals } from '../approvals.js';
import type { RunContext } from './provider.js';
const presentation = new Set([
  'report_trigger_conflict',
  'gesture',
  'offer_choices',
  'show_objects',
  'check_hatching_topic',
]);
const reads = new Set([
  'mcp_inventory',
  'mcp_resources',
  'read_mail',
  'list_calendar_events',
  'list_reminders',
  'read_objects',
  'search_journal',
  'search_history',
  'list_decisions',
  'read_skill',
  'list_files',
  'read_file',
  'browser_read',
  'list_vault',
  'browser_close',
]);
const sources = new Set([
  ...reads,
  'mcp_inventory',
  'mcp_call',
  'mcp_resources',
  'search_mail',
  'search_skill_catalog',
  'WebSearch',
  'WebFetch',
  'run_command',
  'start_background_process',
  'Agent',
]);
export function externalTool(name: string) {
  return sources.has(name) || name.startsWith('browser_');
}

/** Ein Zustand pro Modelllauf, geteilt von allen gleichzeitigen Werkzeugaufrufen. */
export class RunPolicy {
  #external: boolean;
  constructor(
    private readonly context: RunContext,
    private readonly approvals?: Approvals,
  ) {
    this.#external = !!context.external;
  }
  needsConsent(name: string) {
    return (
      name === 'add_decision' ||
      name === 'install_subscription' ||
      name === 'mcp_call' ||
      (this.#external && !presentation.has(name) && !reads.has(name))
    );
  }
  async allow(name: string, args: unknown, external = externalTool(name)) {
    const { signal, conversationId } = this.context;
    if (signal.aborted) return false;
    const ask = this.needsConsent(name);
    if (!this.#external && external) {
      this.context.markExternal?.();
      this.#external = true;
    }
    if (!ask) return true;
    if (!this.approvals) return false;
    const targets = Object.entries((args ?? {}) as Record<string, unknown>)
      .filter(
        ([key, value]) =>
          [
            'path',
            'cwd',
            'enabled',
            'selector',
            'id',
            'command',
            'name',
            'to',
            'run',
            'title',
            'subject',
            'query',
            'url',
          ].includes(key) && typeof value === 'string',
      )
      .map(
        ([key, value]) =>
          key + ' ' + (key === 'url' ? (String(value).split(/[?#]/)[0] ?? '') : String(value)),
      );
    const command =
      name === 'add_decision' || name === 'install_subscription' || name === 'mcp_call'
        ? name + ' ' + JSON.stringify(args)
        : [name, ...targets].join('\n');
    const verdict = await this.approvals.check({
      external: true,
      command,
      conversationId,
      attach: (id) => {
        this.context.attach(id);
      },
      signal,
    });
    return verdict.ok;
  }
}

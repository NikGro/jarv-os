import { createSdkMcpServer, query, tool, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { models } from './models.js';
import type {
  AgentOutput,
  AgentProvider,
  AgentRunInput,
  AgentTool,
  RunContext,
} from './provider.js';

const SERVER_NAME = 'jarvos';
const TOOL_PREFIX = `mcp__${SERVER_NAME}__`;

/** Fehlercodes des SDK, die bedeuten: Es gibt keinen gültigen Zugang zu Claude. */
const authErrors = new Set(['authentication_failed', 'oauth_org_not_allowed', 'billing_error']);

/** Übersetzt eine Nachricht des SDK in das, was Jarv-OS braucht. Alles andere wird ignoriert. */
export function mapSdkMessage(message: SDKMessage): AgentOutput | null {
  switch (message.type) {
    case 'stream_event': {
      const { event } = message;
      if (message.parent_tool_use_id !== null) return null;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        return { type: 'text', delta: event.delta.text };
      }
      if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
        const { name } = event.content_block;
        return {
          type: 'tool',
          name: name.startsWith(TOOL_PREFIX) ? name.slice(TOOL_PREFIX.length) : name,
        };
      }
      return null;
    }
    case 'assistant':
      if (message.error && authErrors.has(message.error)) {
        return { type: 'error', reason: 'not_connected', detail: message.error };
      }
      return null;
    case 'result':
      if (message.subtype === 'success' && !message.is_error) {
        return { type: 'done', sessionId: message.session_id };
      }
      return {
        type: 'error',
        reason: 'failed',
        detail: message.subtype === 'success' ? message.result : message.errors.join('; '),
      };
    default:
      return null;
  }
}

function toSdkTool(agentTool: AgentTool, context: RunContext) {
  return tool(agentTool.name, agentTool.description, agentTool.input, async (args) => {
    try {
      const text = await agentTool.run(args, context);
      return { content: [{ type: 'text' as const, text }] };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      return { content: [{ type: 'text' as const, text }], isError: true };
    }
  });
}

export interface ClaudeProviderOptions {
  /** Arbeitsverzeichnis und Ablage der Sitzungen von Claude Code. */
  workDir: string;
  configDir: string;
}

/**
 * Claude über Claude Code im Hintergrund, gesteuert vom Agent SDK.
 * Der Zugang kommt aus der Anmeldung des Nutzers (CLAUDE_CODE_OAUTH_TOKEN).
 * Eingebaute Werkzeuge sind aus: Der Agent arbeitet nur mit Jarv-OS-Werkzeugen,
 * bis die abgeschotteten Arbeitsplätze da sind.
 */
export class ClaudeProvider implements AgentProvider {
  constructor(private readonly options: ClaudeProviderOptions) {}

  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    const server = createSdkMcpServer({
      name: SERVER_NAME,
      tools: input.tools.map((t) => toSdkTool(t, input.context)),
    });
    const abortController = new AbortController();
    input.signal?.addEventListener('abort', () => {
      abortController.abort();
    });

    const messages = query({
      prompt: input.prompt,
      options: {
        model: models.main,
        systemPrompt: input.systemPrompt,
        tools: [],
        mcpServers: { [SERVER_NAME]: server },
        allowedTools: input.tools.map((t) => `${TOOL_PREFIX}${t.name}`),
        permissionMode: 'dontAsk',
        settingSources: [],
        includePartialMessages: true,
        cwd: this.options.workDir,
        env: { ...process.env, CLAUDE_CONFIG_DIR: this.options.configDir },
        abortController,
        ...(input.sessionId ? { resume: input.sessionId } : {}),
      },
    });

    try {
      for await (const message of messages) {
        const output = mapSdkMessage(message);
        if (output) yield output;
        if (output?.type === 'error') return;
      }
    } catch (error) {
      yield {
        type: 'error',
        reason: 'failed',
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

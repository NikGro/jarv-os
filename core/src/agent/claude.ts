import type { Approvals } from '../approvals.js';
import { RunPolicy } from './policy.js';
import {
  createSdkMcpServer,
  query,
  tool,
  type SDKControlGetUsageResponse,
  type SDKMessage,
  type SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import { DEFAULT_MODELS, type ModelChoice, type UsageWindow } from '@jarvos/schema';
import { TOKEN_ENV, type Credentials, type Verdict } from '../account.js';
import type {
  AgentOutput,
  AgentProvider,
  AgentRunInput,
  AgentTool,
  RunContext,
} from './provider.js';

const SERVER_NAME = 'jarvos';
const TOOL_PREFIX = `mcp__${SERVER_NAME}__`;
/** Das eingebaute Werkzeug von Claude Code, mit dem der Agent Subagenten startet. */
const AGENT_TOOL = 'Agent';
/** Eingebaute Werkzeuge von Claude Code für das Web: suchen und Seiten lesen. */
export const WEB_TOOLS = ['WebSearch', 'WebFetch'] as const;

const toolName = (name: string) =>
  name.startsWith(TOOL_PREFIX) ? name.slice(TOOL_PREFIX.length) : name;

/**
 * Der Helfer, an den der Agent Teilaufgaben abgibt. Er arbeitet mit dem Modell für Subagenten
 * und denselben Jarv-OS-Werkzeugen, startet aber selbst keine weiteren Subagenten.
 */
const subagents = (model: string) => ({
  helper: {
    description:
      'A helper for a self-contained part of the work: research, reading or processing files, or a step that can run in parallel with others. Give it everything it needs in the prompt; it reports back a summary.',
    prompt:
      'You are a helper of a personal assistant. Do the task you are given with the tools you have, then reply with a short summary of what you did and found. You do not talk to the user directly.',
    model,
    disallowedTools: [AGENT_TOOL],
  },
});

const taskStates = { completed: 'done', failed: 'failed', stopped: 'stopped' } as const;

/** Fehlercodes des SDK, die bedeuten: Es gibt keinen gültigen Zugang zu Claude. */
const authErrors = new Set([
  'authentication_failed',
  'oauth_org_not_allowed',
  'billing_error',
  'account_on_hold',
  'verification_required',
]);

/** Andere Wege zu Claude als das Abo sind abgeschaltet, damit immer das Token des Nutzers gilt. */
const foreignAuth = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'];

/**
 * Ab diesem Anteil des Kontextfensters verdichtet Claude Code das Gespräch. Früh verdichten
 * hält lange Gespräche schnell und günstig; mit einem großen Fenster bleibt genug Verlauf.
 */
export const COMPACT_AT_PERCENT = 25;

function claudeEnv(token: string, configDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_CONFIG_DIR: configDir,
    [TOKEN_ENV]: token,
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: String(COMPACT_AT_PERCENT),
    // Subagenten enden mit dem Lauf, der sie startet; Hintergrundarbeit verwaltet Jarv-OS selbst.
    CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
  };
  for (const name of foreignAuth) env[name] = undefined;
  return env;
}

/** Unix-Sekunden als ISO-Zeit; ohne Angabe `null`. */
const isoFromSeconds = (seconds: number | undefined): string | null =>
  seconds === undefined ? null : new Date(seconds * 1000).toISOString();

/**
 * Was eine Nachricht des SDK über das Kontingent des Abos sagt: erschöpft bis wann, wieder
 * frei (`false`) oder nichts (`undefined`).
 */
export function limitOf(message: SDKMessage): string | null | false | undefined {
  if (message.type === 'rate_limit_event') {
    const { status, resetsAt } = message.rate_limit_info;
    return status === 'rejected' ? isoFromSeconds(resetsAt) : false;
  }
  if (message.type === 'system' && message.subtype === 'api_retry' && message.usage_limit) {
    return isoFromSeconds(message.usage_limit.resets_at);
  }
  return undefined;
}

/** Übersetzt eine Nachricht des SDK in das, was Jarv-OS braucht. Alles andere wird ignoriert. */
export function mapSdkMessage(message: SDKMessage): AgentOutput | null {
  switch (message.type) {
    case 'stream_event': {
      const { event } = message;
      if (message.parent_tool_use_id !== null) return null;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        return { type: 'text', delta: event.delta.text };
      }
      if (
        event.type === 'content_block_start' &&
        (event.content_block.type === 'thinking' ||
          event.content_block.type === 'redacted_thinking')
      ) {
        return { type: 'thinking' };
      }
      if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
        return { type: 'tool', name: toolName(event.content_block.name) };
      }
      return null;
    }
    case 'user': {
      // Ergebnisse der Werkzeuge kommen als Nachricht an das Modell zurück.
      const { content } = message.message;
      if (message.parent_tool_use_id !== null || typeof content === 'string') return null;
      let found = false;
      let ok = true;
      for (const block of content) {
        if (block.type !== 'tool_result') continue;
        found = true;
        if (block.is_error) ok = false;
      }
      return found ? { type: 'tool_result', ok } : null;
    }
    case 'assistant':
      if (message.error && authErrors.has(message.error)) {
        return { type: 'error', reason: 'not_connected', detail: message.error };
      }
      if (message.error === 'rate_limit') {
        return { type: 'error', reason: 'limited', detail: message.error };
      }
      return null;
    case 'system':
      switch (message.subtype) {
        case 'task_started':
          return {
            type: 'subagent_started',
            id: message.task_id,
            title: message.description,
            prompt: message.prompt ?? '',
          };
        case 'task_progress': {
          const text = message.summary ?? message.last_tool_name;
          return text
            ? { type: 'subagent_progress', id: message.task_id, text: toolName(text) }
            : null;
        }
        case 'task_notification':
          return {
            type: 'subagent_ended',
            id: message.task_id,
            state: taskStates[message.status],
            summary: message.summary,
          };
        default:
          return null;
      }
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

function toSdkTool(agentTool: AgentTool, context: RunContext, policy: RunPolicy | null) {
  return tool(agentTool.name, agentTool.description, agentTool.input, async (args) => {
    try {
      const consent = policy?.needsConsent(agentTool.name);
      if (policy && !(await policy.allow(agentTool.name, args, agentTool.external)))
        throw new Error('Action not approved. Do not retry.');
      context.signal.throwIfAborted();
      const scoped = consent
        ? {
            ...context,
            approvedCommands: new Set(
              Object.entries(args).flatMap(([k, v]) =>
                (k === 'command' || k === 'run') && typeof v === 'string' ? [v] : [],
              ),
            ),
          }
        : context;
      const text = await agentTool.run(args, scoped);
      return { content: [{ type: 'text' as const, text }] };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      return { content: [{ type: 'text' as const, text }], isError: true };
    }
  });
}

export interface ClaudeProviderOptions {
  approvals?: Approvals;
  /** Arbeitsverzeichnis und Ablage der Sitzungen von Claude Code. */
  workDir: string;
  configDir: string;
  credentials: Credentials;
  /** Die Modelle, die gerade gelten; wird bei jedem Lauf neu gelesen. */
  models: () => ModelChoice;
}

/** Wie lange eine Prüfanfrage höchstens dauern darf. */
const VERIFY_TIMEOUT_MS = 60_000;

/** Probiert ein Token mit einer winzigen Anfrage an das schnelle Modell aus. */
export async function verifyClaudeToken(
  token: string,
  options: Pick<ClaudeProviderOptions, 'workDir' | 'configDir'>,
): Promise<Verdict> {
  const abortController = new AbortController();
  const timer = setTimeout(() => {
    abortController.abort();
  }, VERIFY_TIMEOUT_MS);
  try {
    const messages = query({
      prompt: 'Reply with OK.',
      options: {
        model: DEFAULT_MODELS.fast,
        tools: [],
        maxTurns: 1,
        settingSources: [],
        persistSession: false,
        cwd: options.workDir,
        env: claudeEnv(token, options.configDir),
        abortController,
      },
    });
    for await (const message of messages) {
      const output = mapSdkMessage(message);
      if (output?.type === 'done') return 'ok';
      if (output?.type === 'error')
        return output.reason === 'not_connected' ? 'rejected' : 'unreachable';
    }
    return 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}

type RateLimits = NonNullable<SDKControlGetUsageResponse['rate_limits']>;
interface RateWindow {
  utilization: number | null;
  resets_at: string | null;
}

/** Bringt die Kontingente, wie Claude Code sie meldet, in die Form von Jarv-OS. */
export function usageWindows(limits: RateLimits): UsageWindow[] {
  const windows: UsageWindow[] = [];
  const add = (kind: UsageWindow['kind'], label: string | null, window?: RateWindow | null) => {
    if (window?.utilization == null) return;
    windows.push({ kind, label, utilization: window.utilization, resetsAt: window.resets_at });
  };
  add('five_hour', null, limits.five_hour);
  add('seven_day', null, limits.seven_day);
  add('model', 'Opus', limits.seven_day_opus);
  add('model', 'Sonnet', limits.seven_day_sonnet);
  for (const window of limits.model_scoped ?? []) add('model', window.display_name, window);
  return windows;
}

/** Wie lange das Abfragen der Kontingente höchstens dauern darf. */
const USAGE_TIMEOUT_MS = 20_000;

/**
 * Fragt die Kontingente des Abos ab. Das SDK bietet dafür nur eine ausdrücklich
 * experimentelle Abfrage; sie bleibt deshalb hier gekapselt, und jeder Fehler ergibt `null`.
 */
export async function readClaudeUsage(
  token: string,
  options: Pick<ClaudeProviderOptions, 'workDir' | 'configDir'>,
): Promise<UsageWindow[] | null> {
  const abortController = new AbortController();
  const timer = setTimeout(() => {
    abortController.abort();
  }, USAGE_TIMEOUT_MS);
  // Die Abfrage braucht eine offene Sitzung; dieser Eingang schickt nie eine Nachricht.
  const idle: AsyncIterable<SDKUserMessage> = {
    [Symbol.asyncIterator]: () => ({
      next: () =>
        new Promise<IteratorResult<SDKUserMessage>>((resolve) => {
          abortController.signal.addEventListener('abort', () => {
            resolve({ done: true, value: undefined });
          });
        }),
    }),
  };
  try {
    const session = query({
      prompt: idle,
      options: {
        model: DEFAULT_MODELS.fast,
        tools: [],
        settingSources: [],
        persistSession: false,
        cwd: options.workDir,
        env: claudeEnv(token, options.configDir),
        abortController,
      },
    });
    const usage = await session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
      skipBehaviors: true,
    });
    return usage.rate_limits ? usageWindows(usage.rate_limits) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    abortController.abort();
  }
}

/**
 * Claude über Claude Code im Hintergrund, gesteuert vom Agent SDK.
 * Der Zugang kommt aus dem verbundenen Claude-Konto des Nutzers.
 * Von den eingebauten Werkzeugen ist nur das Starten von Subagenten an (nicht in
 * eigenständigen Läufen); sonst arbeitet der Agent mit Jarv-OS-Werkzeugen.
 */
export class ClaudeProvider implements AgentProvider {
  constructor(private readonly options: ClaudeProviderOptions) {}

  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    const { credentials } = this.options;
    const token = credentials.token();
    if (!token) {
      yield { type: 'error', reason: 'not_connected', detail: 'Kein Claude-Konto verbunden' };
      return;
    }
    const policy =
      input.standalone && !input.context.external
        ? null
        : new RunPolicy(input.context, this.options.approvals);
    const server = createSdkMcpServer({
      name: SERVER_NAME,
      tools: input.tools.map((t) => toSdkTool(t, input.context, policy)),
    });
    const abortController = new AbortController();
    input.signal?.addEventListener('abort', () => {
      abortController.abort();
    });

    const models = this.options.models();
    const messages = query({
      prompt: input.prompt,
      options: {
        model: models[input.model ?? 'main'],
        systemPrompt: input.systemPrompt,
        ...(input.standalone
          ? { tools: [], persistSession: false }
          : { tools: [AGENT_TOOL, ...WEB_TOOLS], agents: subagents(models.worker) }),
        mcpServers: { [SERVER_NAME]: server },
        hooks: {
          PreToolUse: [
            {
              hooks: [
                async (event) => {
                  if (
                    policy &&
                    event.hook_event_name === 'PreToolUse' &&
                    [AGENT_TOOL, ...WEB_TOOLS].some((name) => name === event.tool_name) &&
                    !(await policy.allow(event.tool_name, event.tool_input))
                  )
                    return {
                      hookSpecificOutput: {
                        hookEventName: 'PreToolUse',
                        permissionDecision: 'deny',
                        permissionDecisionReason: 'Action not approved.',
                      },
                    };
                  return {};
                },
              ],
            },
          ],
        },
        allowedTools: [
          ...(input.standalone ? [] : [AGENT_TOOL, ...WEB_TOOLS]),
          ...input.tools.map((t) => `${TOOL_PREFIX}${t.name}`),
        ],
        permissionMode: 'dontAsk',
        settingSources: [],
        includePartialMessages: true,
        cwd: this.options.workDir,
        env: claudeEnv(token, this.options.configDir),
        abortController,
        ...(input.sessionId ? { resume: input.sessionId } : {}),
      },
    });

    try {
      for await (const message of messages) {
        const limit = limitOf(message);
        if (limit !== undefined) credentials.limit(limit, token);
        const output = mapSdkMessage(message);
        if (!output) continue;
        if (output.type === 'done') credentials.report(true, token);
        if (output.type === 'error' && output.reason === 'not_connected')
          credentials.report(false, token);
        yield output;
        if (output.type === 'error') return;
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

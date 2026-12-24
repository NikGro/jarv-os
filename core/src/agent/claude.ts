import { PassThrough } from 'node:stream';
import {
  createSdkMcpServer,
  query,
  tool,
  type ModelUsage,
  type SDKControlGetUsageResponse,
  type SDKMessage,
  type SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import { DEFAULT_MODELS, type ModelChoice, type UsageWindow } from '@jarvos/schema';
import type { Meter, Totals } from '../consumption.js';
import { TOKEN_ENV, type Credentials, type Verdict } from '../account.js';
import { fitResult } from './excerpt.js';
import {
  withSituation,
  type AgentOutput,
  type AgentProvider,
  type AgentRunInput,
  type AgentTool,
  type Insertions,
  type RunContext,
  type Situation,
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
    // Meldet, wann alles Eingeschobene beantwortet ist (siehe `run`).
    CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1',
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

/** Der Stand je Modell aus der Abschlussmeldung eines Laufs. */
const totalsOf = (usage: Record<string, ModelUsage>): Totals =>
  Object.fromEntries(
    Object.entries(usage).map(([model, u]) => [
      model.replace(/\[.*$/, ''),
      {
        input: u.inputTokens,
        cacheRead: u.cacheReadInputTokens,
        cacheWrite: u.cacheCreationInputTokens,
        output: u.outputTokens,
      },
    ]),
  );

/**
 * Der Eingang eines Laufs: erst der Auftrag, dann alles, was die Person einschiebt. Claude Code
 * liest es zwischen zwei Schritten, ohne die Arbeit abzubrechen.
 */
function openInput(prompt: string, insertions: Insertions) {
  const input = new PassThrough({ objectMode: true });
  const push = (content: string) => {
    if (!input.writable) return;
    input.write({
      type: 'user',
      message: { role: 'user', content },
      parent_tool_use_id: null,
      priority: 'next',
      origin: { kind: 'human' },
    } satisfies SDKUserMessage);
  };
  push(prompt);
  insertions.listen(push);
  return {
    messages: input as AsyncIterable<SDKUserMessage>,
    close: () => {
      input.end();
    },
  };
}

function toSdkTool(agentTool: AgentTool, context: RunContext) {
  return tool(agentTool.name, agentTool.description, agentTool.input, async (args) => {
    try {
      context.signal.throwIfAborted();
      const text = fitResult(await agentTool.run(args, context));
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
  credentials: Credentials;
  meter: Meter;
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
  /** Was jede Sitzung vom Stand der Umgebung schon weiß; mitgeschickt wird nur Geändertes. */
  readonly #told = new Map<string, Situation>();

  constructor(private readonly options: ClaudeProviderOptions) {}

  async *run(input: AgentRunInput): AsyncIterable<AgentOutput> {
    const { credentials } = this.options;
    const token = credentials.token();
    if (!token) {
      yield { type: 'error', reason: 'not_connected', detail: 'Kein Claude-Konto verbunden' };
      return;
    }
    const server = createSdkMcpServer({
      name: SERVER_NAME,
      tools: input.tools.map((t) => toSdkTool(t, input.context)),
    });
    const abortController = new AbortController();
    input.signal?.addEventListener('abort', () => {
      abortController.abort();
    });

    const known = this.#told.get(input.sessionId ?? '') ?? {};
    const news = Object.fromEntries(
      Object.entries(input.situation ?? {}).filter(([title, body]) => known[title] !== body),
    );
    // Bricht der Lauf ab, ist offen, was die Sitzung gesehen hat; dann kommt alles noch einmal.
    if (input.sessionId) this.#told.delete(input.sessionId);
    let compacted = false;

    const models = this.options.models();
    const main = models[input.model ?? 'main'];
    const { insertions } = input;
    const prompt = withSituation(input.prompt, news);
    const stream = insertions && openInput(prompt, insertions);
    /** Mit offenem Eingang ist ein Ergebnis erst endgültig, wenn Claude Code nichts mehr vorhat. */
    let result: AgentOutput | null = null;
    const messages = query({
      prompt: stream?.messages ?? prompt,
      options: {
        model: main,
        systemPrompt: input.systemPrompt,
        ...(input.standalone
          ? { tools: [], persistSession: false }
          : { tools: [AGENT_TOOL, ...WEB_TOOLS], agents: subagents(models.worker) }),
        mcpServers: { [SERVER_NAME]: server },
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
        // Beim Verdichten kann der Stand verloren gehen; danach kommt er einmal vollständig.
        if (message.type === 'system' && message.subtype === 'compact_boundary') compacted = true;
        if (message.type === 'result') {
          const spent = this.options.meter.since(
            message.session_id,
            totalsOf(message.modelUsage),
            input.sessionId !== null,
          );
          for (const [model, tokens] of Object.entries(spent)) {
            const own = input.purpose !== 'chat' || model === main.replace(/\[.*$/, '');
            this.options.meter.record(own ? input.purpose : 'helper', model, tokens);
          }
        }
        const idle =
          message.type === 'system' &&
          message.subtype === 'session_state_changed' &&
          message.state === 'idle';
        const mapped: AgentOutput | null = idle ? result : mapSdkMessage(message);
        if (!mapped) continue;
        if (stream && mapped.type === 'done' && !idle) {
          result = mapped;
          continue;
        }
        // Eingeschobenes liest das Modell mit dem nächsten Ergebnis eines Werkzeugs oder,
        // wenn keins mehr kommt, gleich nach seiner Antwort.
        if (mapped.type === 'tool_result' || result) insertions?.accept();
        result = null;
        const output = mapped;
        if (output.type === 'done') {
          stream?.close();
          credentials.report(true, token);
          if (input.situation && !compacted) this.#told.set(output.sessionId, input.situation);
        }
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

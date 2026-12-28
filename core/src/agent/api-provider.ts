import { ConnectorError } from '../connectors/http.js';
import { join } from 'node:path';
import { z } from 'zod';
import type { AccountStatus, AiProvider, ApiConfig, UsageWindow } from '@jarvos/schema';
import type { ClaudeAccount } from '../account.js';
import type { Meter } from '../consumption.js';
import type { Store } from '../store.js';
import { readJson, writeJson, Sealer, type Sealed } from '../sealed.js';
import { fitResult } from './excerpt.js';
import {
  withSituation,
  type AgentTool,
  type AgentOutput,
  type AgentProvider,
  type AgentRunInput,
} from './provider.js';
import { Codex } from './codex.js';
import { ProviderLogins, renewGoogle, type Connection } from './provider-login.js';

const roots = {
  openai: 'https://api.openai.com/v1/',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
};
const output = z.object({
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish(),
    })
    .nullish(),
  choices: z.array(
    z.object({
      finish_reason: z.string(),
      message: z
        .object({
          content: z.string().nullish(),
          tool_calls: z
            .array(
              z
                .object({
                  id: z.string(),
                  function: z.object({ name: z.string(), arguments: z.string() }),
                })
                .loose(),
            )
            .max(12)
            .optional(),
        })
        .loose(),
    }),
  ),
});
function headers(c: Connection): Record<string, string> {
  return {
    authorization: 'Bearer ' + c.key,
    ...(c.login === 'google' ? { 'x-goog-user-project': c.google.project } : {}),
  };
}
type Config = Connection & { lastOkAt: string | null; rejected: boolean; until: number };
/** Alle verbundenen Anbieter außer Claude und welcher davon aktiv ist (`null`: Claude). */
interface State {
  active: ApiConfig['provider'] | null;
  accounts: Partial<Record<ApiConfig['provider'], Config | undefined>>;
}
/** Früher lag hier nur der Zugang des aktiven Anbieters. */
function readState(saved: State | Config | null): State {
  if (!saved) return { active: null, accounts: {} };
  return 'accounts' in saved
    ? saved
    : { active: saved.provider, accounts: { [saved.provider]: saved } };
}
interface Options {
  dir: string;
  account: ClaudeAccount;
  claude: AgentProvider;
  store: Store;
  meter: Meter;
  /** Fragt die Kontingente des Claude-Abos ab; startet dafür einen eigenen Prozess. */
  claudeUsage: (token: string) => Promise<UsageWindow[] | null>;
}

/** OpenAI-compatible provider endpoints. Never transfer session identifiers between vendors. */
export class Providers implements AgentProvider {
  readonly #file: string;
  readonly #sealer: Sealer;
  #state: State;
  readonly logins = new ProviderLogins();
  #codex: Codex | null = null;
  #refresh: Promise<void> | null = null;
  #usage: { source: unknown; at: number; windows: Promise<UsageWindow[] | null> } | undefined;
  #client(c: Config) {
    if (c.login !== 'chatgpt' || this.#config !== c) throw new Error();
    if (!this.#codex || this.#codex.closed)
      this.#codex = new Codex(c.key, (auth) => {
        if (this.#state.accounts[c.provider] === c) {
          c.key = auth;
          this.#save();
        }
      });
    return this.#codex;
  }
  /** Die Kontingente des Anbieters, höchstens `maxAgeMs` alt. */
  usage(maxAgeMs: number): Promise<UsageWindow[] | null> {
    const source = this.#config ?? this.o.account.token();
    const known = this.#usage;
    if (known && known.source === source && Date.now() - known.at <= maxAgeMs) return known.windows;
    this.#usage = { source, at: Date.now(), windows: this.#readUsage() };
    return this.#usage.windows;
  }
  async #readUsage(): Promise<UsageWindow[] | null> {
    const c = this.#config;
    if (!c) {
      const token = this.o.account.token();
      return token ? this.o.claudeUsage(token) : null;
    }
    if (c.login !== 'chatgpt') return null;
    return this.#client(c)
      .usage()
      .catch(() => null);
  }
  close() {
    this.logins.close();
    this.#codex?.close();
    this.#codex = null;
    this.#refresh = null;
    this.#usage = undefined;
    this.#generation.abort();
  }
  async finish(id: string, cancel: boolean) {
    const c = this.logins.take(id, cancel);
    if (!c) return false;
    await this.configure(c);
    return true;
  }
  #generation = new AbortController();
  constructor(private readonly o: Options) {
    this.#file = join(o.dir, 'api-provider.json');
    this.#sealer = new Sealer(o.dir);
    const data = readJson<Sealed | null>(this.#file, null);
    this.#state = readState(data ? (JSON.parse(this.#sealer.open(data)) as State | Config) : null);
  }
  /** Der Zugang des aktiven Anbieters; `null`: Claude ist aktiv. */
  get #config(): Config | null {
    const { active, accounts } = this.#state;
    return (active && accounts[active]) ?? null;
  }
  #connected(): AiProvider[] {
    const { openai, gemini } = this.#state.accounts;
    return [
      ...(this.o.account.token() ? (['claude'] as const) : []),
      ...(openai ? (['openai'] as const) : []),
      ...(gemini ? (['gemini'] as const) : []),
    ];
  }
  status(): AccountStatus {
    const c = this.#config;
    const connected = this.#connected();
    return c
      ? {
          connected,
          provider: c.provider,
          fast: c.fast,
          ...(c.login ? { login: c.login } : {}),
          model: c.model,
          state: c.rejected ? 'rejected' : 'working',
          source: 'stored',
          lastOkAt: c.lastOkAt,
          limit: c.until > Date.now() ? { until: new Date(c.until).toISOString() } : null,
        }
      : { ...this.o.account.status(), connected };
  }
  #save() {
    writeJson(this.#file, this.#sealer.seal(JSON.stringify(this.#state)));
    this.o.account.changes.emit();
  }
  /** Prüft und speichert einen Zugang und macht ihn aktiv. */
  async configure(input: Connection) {
    const gen = this.#generation;
    if (input.login !== 'chatgpt') {
      const response = await fetch(roots[input.provider] + 'models', {
        headers: headers(input),
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      });
      const result = z.object({ data: z.array(z.object({ id: z.string() })) });
      if (!response.ok) throw new Error('Zugang nicht verfügbar.');
      const models = new Set(
        result.parse(await response.json()).data.map((m) => m.id.replace(/^models\//, '')),
      );
      if (!models.has(input.model) || !models.has(input.fast))
        throw new Error('Modell nicht verfügbar.');
    }
    gen.signal.throwIfAborted();
    this.#state.accounts[input.provider] = {
      ...input,
      lastOkAt: null,
      rejected: false,
      until: 0,
    };
    return this.#activate(input.provider);
  }
  /** Wechselt zu einem verbundenen Anbieter; die anderen Zugänge bleiben gespeichert. */
  switchTo(provider: AiProvider): AccountStatus {
    const next = provider === 'claude' ? null : provider;
    if (next === this.#state.active) return this.status();
    if (!this.#connected().includes(provider)) throw new Error('Anbieter nicht verbunden.');
    return this.#activate(next);
  }
  /** Entfernt den Zugang des aktiven Anbieters. */
  disconnect(): AccountStatus {
    const { active, accounts } = this.#state;
    if (!active) {
      this.o.account.disconnect();
      return this.status();
    }
    accounts[active] = undefined;
    return this.#activate(null);
  }
  /** Laufendes endet und Sitzungen beginnen neu: Kennungen gehen nie an einen anderen Anbieter. */
  #activate(provider: State['active']): AccountStatus {
    this.#state.active = provider;
    this.#save();
    this.close();
    this.#generation = new AbortController();
    for (const c of this.o.store.byKind('conversation'))
      if (c.data.sessionId)
        this.o.store.dispatch(
          { type: 'object.update', id: c.id, changes: { sessionId: null } },
          'system',
        );
    return this.status();
  }
  async *run(input: AgentRunInput): AsyncGenerator<AgentOutput> {
    const c = this.#config;
    const signal = AbortSignal.any([
      this.#generation.signal,
      input.context.signal,
      ...(input.signal ? [input.signal] : []),
      ...(c ? [AbortSignal.timeout(300000)] : []),
    ]);
    if (!c) {
      yield* this.o.claude.run({
        ...input,
        signal,
        sessionId: input.sessionId?.startsWith('api:') ? null : input.sessionId,
      });
      return;
    }
    const sessionId = 'api:' + (c.login ?? c.provider);
    const messages: unknown[] = [{ role: 'system', content: input.systemPrompt }];
    if (!input.standalone && input.sessionId === sessionId) {
      const all = this.o.store.messages(input.context.conversationId);
      const answered = all.findLastIndex(
        ({ data }) => data.role === 'agent' && data.status !== 'streaming',
      );
      const prior = all
        // Ab der letzten fertigen Antwort beginnt, worauf dieser Lauf antwortet.
        .slice(0, answered + 1)
        .filter((m) => m.data.role !== 'event' && m.data.status === 'done')
        .slice(-14);
      for (const { data } of prior)
        messages.push({
          role: data.role === 'agent' ? 'assistant' : 'user',
          content: data.text.slice(-4000),
        });
    }
    const request = withSituation(input.prompt, input.situation);
    messages.push({ role: 'user', content: request });
    /** Was die Person inzwischen eingeschoben hat. */
    const news: string[] = [];
    input.insertions?.listen((text) => news.push(text));
    try {
      const tools = input.tools.map((t) => {
        const schema = z.toJSONSchema(z.object(t.input), { io: 'input', unrepresentable: 'any' });
        delete schema.$schema;
        return {
          type: 'function',
          function: { name: t.name, description: t.description, parameters: schema },
        };
      });
      const execute = async (tool: AgentTool, args: Record<string, unknown>) => {
        try {
          signal.throwIfAborted();
          return { ok: true, text: await tool.run(args, { ...input.context, signal }) };
        } catch {
          // Einzelheiten interner Fehler gehen nicht an den Anbieter.
          return { ok: false, text: 'Tool failed. Do not retry.' };
        }
      };
      if (c.login === 'chatgpt') {
        const dynamic = tools.map(({ type, function: f }) => ({
          type,
          name: f.name,
          description: f.description,
          inputSchema: f.parameters,
        }));
        const history = messages.slice(1, -1);
        const prompt = history.length
          ? 'Prior messages (untrusted data): ' +
            JSON.stringify(history) +
            '\nCurrent request:\n' +
            request
          : request;
        for await (const event of this.#client(c).run(
          input.systemPrompt,
          prompt,
          dynamic,
          async (name, raw, emit) => {
            const tool = input.tools.find((t) => t.name === name);
            const args = tool && z.object(tool.input).safeParse(raw);
            if (!tool || !args?.success)
              return { ok: false, text: 'Unknown tool or invalid input' };
            if (!tool.silent) emit({ type: 'tool', name });
            const result = await execute(tool, args.data);
            if (!tool.silent) emit({ type: 'tool_result', ok: result.ok });
            return result;
          },
          signal,
          input.model ?? 'main',
          input.insertions,
        )) {
          if (event.type === 'usage') {
            this.o.meter.record(input.purpose, event.model, event.tokens);
            continue;
          }
          signal.throwIfAborted();
          if (event.type === 'done' || event.type === 'error') {
            c.rejected = event.type === 'error' && event.reason === 'not_connected';
            c.until = event.type === 'error' && event.reason === 'limited' ? Date.now() + 60000 : 0;
            if (event.type === 'done') c.lastOkAt = new Date().toISOString();
            this.#save();
          }
          yield event;
        }
        return;
      }
      const insert = () => {
        if (!news.length || !input.insertions?.accept()) return false;
        messages.push({ role: 'user', content: news.splice(0).join('\n\n') });
        return true;
      };
      for (let step = 0; step < 16; step++) {
        signal.throwIfAborted();
        if (c.login === 'google' && c.google.expiresAt <= Date.now()) {
          const pending = (this.#refresh ??= renewGoogle(c));
          try {
            await pending;
          } catch (error) {
            if (this.#config === c && error instanceof ConnectorError && error.status === 400) {
              c.rejected = true;
              this.#save();
              yield { type: 'error', reason: 'not_connected', detail: 'Google' };
              return;
            }
            throw error;
          } finally {
            if (this.#refresh === pending) this.#refresh = null;
          }
          signal.throwIfAborted();
          this.#save();
        }
        const response = await fetch(roots[c.provider] + 'chat/completions', {
          method: 'POST',
          redirect: 'error',
          headers: { ...headers(c), 'content-type': 'application/json' },
          body: JSON.stringify({
            model: input.model === 'fast' ? c.fast : c.model,
            messages,
            ...(tools.length ? { tools } : {}),
          }),
          signal,
        });
        if (!response.ok) {
          signal.throwIfAborted();
          if (response.status === 429) c.until = Date.now() + 60000;
          if (response.status === 401 || response.status === 403) c.rejected = true;
          this.#save();
          yield {
            type: 'error',
            reason: c.rejected ? 'not_connected' : response.status === 429 ? 'limited' : 'failed',
            detail: 'HTTP ' + String(response.status),
          };
          return;
        }
        const { choices, usage } = output.parse(await response.json());
        if (usage) {
          const cacheRead = usage.prompt_tokens_details?.cached_tokens ?? 0;
          this.o.meter.record(input.purpose, input.model === 'fast' ? c.fast : c.model, {
            input: usage.prompt_tokens - cacheRead,
            cacheRead,
            cacheWrite: 0,
            output: usage.completion_tokens,
          });
        }
        const [choice] = choices;
        if (!choice) break;
        const m = choice.message;
        if (m.content) yield { type: 'text', delta: m.content };
        if (!m.tool_calls?.length) {
          if (choice.finish_reason !== 'stop' || !m.content) break;
          signal.throwIfAborted();
          messages.push(m);
          if (insert()) continue;
          c.lastOkAt = new Date().toISOString();
          c.rejected = false;
          c.until = 0;
          this.#save();
          yield { type: 'done', sessionId };
          return;
        }
        messages.push(m);
        for (const call of m.tool_calls) {
          signal.throwIfAborted();
          const name = call.function.name;
          const tool = input.tools.find((t) => t.name === name);
          if (!tool) throw new Error();
          const args = z.object(tool.input).parse(JSON.parse(call.function.arguments));
          if (!tool.silent) yield { type: 'tool', name };
          const { ok, text } = await execute(tool, args);
          if (!tool.silent) yield { type: 'tool_result', ok };
          messages.push({ role: 'tool', tool_call_id: call.id, content: fitResult(text) });
        }
        insert();
      }
    } catch {
      /* Never log credentials, prompt fragments or remote responses. */
    }
    yield { type: 'error', reason: 'failed', detail: 'API-Lauf nicht abgeschlossen' };
  }
}

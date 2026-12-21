import { ConnectorError } from '../connectors/http.js';
import { join } from 'node:path';
import { z } from 'zod';
import type { AccountStatus, UsageWindow } from '@jarvos/schema';
import type { ClaudeAccount } from '../account.js';
import type { Approvals } from '../approvals.js';
import type { Store } from '../store.js';
import { readJson, writeJson, Sealer, type Sealed } from '../sealed.js';
import type { AgentTool, AgentOutput, AgentProvider, AgentRunInput } from './provider.js';
import { Codex } from './codex.js';
import { ProviderLogins, renewGoogle, type Connection } from './provider-login.js';
import { RunPolicy } from './policy.js';

const roots = {
  openai: 'https://api.openai.com/v1/',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
};
const output = z.object({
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
interface Options {
  dir: string;
  account: ClaudeAccount;
  claude: AgentProvider;
  store: Store;
  approvals: Approvals;
}

/** OpenAI-compatible provider endpoints. Never transfer session identifiers between vendors. */
export class Providers implements AgentProvider {
  readonly #file: string;
  readonly #sealer: Sealer;
  #config: Config | null;
  readonly logins = new ProviderLogins();
  #codex: Codex | null = null;
  #refresh: Promise<void> | null = null;
  #client(c: Config) {
    if (c.login !== 'chatgpt' || this.#config !== c) throw new Error();
    if (!this.#codex || this.#codex.closed)
      this.#codex = new Codex(c.key, (auth) => {
        if (this.#config === c) {
          c.key = auth;
          this.#save(c);
        }
      });
    return this.#codex;
  }
  async usage(): Promise<UsageWindow[] | null> {
    const c = this.#config;
    if (c?.login !== 'chatgpt') return null;
    return this.#client(c)
      .usage()
      .catch(() => null);
  }
  close() {
    this.logins.close();
    this.#codex?.close();
    this.#codex = null;
    this.#refresh = null;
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
    this.#config = data ? (JSON.parse(this.#sealer.open(data)) as Config) : null;
  }
  get api() {
    return !!this.#config;
  }
  status(): AccountStatus {
    const c = this.#config;
    return c
      ? {
          provider: c.provider,
          fast: c.fast,
          claudeAvailable: !!this.o.account.token(),
          ...(c.login ? { login: c.login } : {}),
          model: c.model,
          state: c.rejected ? 'rejected' : 'working',
          source: 'stored',
          lastOkAt: c.lastOkAt,
          limit: c.until > Date.now() ? { until: new Date(c.until).toISOString() } : null,
        }
      : this.o.account.status();
  }
  #save(c: Config | null) {
    writeJson(this.#file, c ? this.#sealer.seal(JSON.stringify(c)) : null);
    this.#config = c;
    this.o.account.changes.emit();
  }
  async configure(input: Connection | null) {
    const gen = this.#generation;
    if (input && input.login !== 'chatgpt') {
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
    this.#save(input ? { ...input, lastOkAt: null, rejected: false, until: 0 } : null);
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
    const policy = new RunPolicy(input.context, this.o.approvals);
    const sessionId = 'api:' + (c.login ?? c.provider);
    const messages: unknown[] = [{ role: 'system', content: input.systemPrompt }];
    if (!input.standalone && input.sessionId === sessionId) {
      const prior = this.o.store
        .messages(input.context.conversationId)
        .slice(0, -2)
        .filter((m) => m.data.role !== 'event' && m.data.status === 'done')
        .slice(-14);
      for (const { data } of prior)
        messages.push({
          role: data.role === 'agent' ? 'assistant' : 'user',
          content: data.text.slice(-4000),
        });
    }
    messages.push({ role: 'user', content: input.prompt });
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
        const name = tool.name;
        let text = 'Tool denied or unavailable. Do not retry.';
        let ok = false;
        try {
          const consent = policy.needsConsent(name);
          if (
            (input.standalone && !input.context.external) ||
            (await policy.allow(name, args, tool.external))
          ) {
            signal.throwIfAborted();
            const approvedCommands = new Set(
              Object.entries(args).flatMap(([k, v]) =>
                consent && ['command', 'run'].includes(k) && typeof v === 'string' ? [v] : [],
              ),
            );
            text = await tool.run(args, { ...input.context, signal, approvedCommands });
            ok = true;
          }
        } catch {
          /* Do not send internal exception details to the provider. */
        }

        return { ok, text };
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
            input.prompt
          : input.prompt;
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
          input.model === 'fast',
        )) {
          signal.throwIfAborted();
          if (event.type === 'done' || event.type === 'error') {
            c.rejected = event.type === 'error' && event.reason === 'not_connected';
            c.until = event.type === 'error' && event.reason === 'limited' ? Date.now() + 60000 : 0;
            if (event.type === 'done') c.lastOkAt = new Date().toISOString();
            this.#save(c);
          }
          yield event;
        }
        return;
      }
      for (let step = 0; step < 16; step++) {
        signal.throwIfAborted();
        if (c.login === 'google' && c.google.expiresAt <= Date.now()) {
          const pending = (this.#refresh ??= renewGoogle(c));
          try {
            await pending;
          } catch (error) {
            if (this.#config === c && error instanceof ConnectorError && error.status === 400) {
              c.rejected = true;
              this.#save(c);
              yield { type: 'error', reason: 'not_connected', detail: 'Google' };
              return;
            }
            throw error;
          } finally {
            if (this.#refresh === pending) this.#refresh = null;
          }
          signal.throwIfAborted();
          this.#save(c);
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
          this.#save(c);
          yield {
            type: 'error',
            reason: c.rejected ? 'not_connected' : response.status === 429 ? 'limited' : 'failed',
            detail: 'HTTP ' + String(response.status),
          };
          return;
        }
        const choice = output.parse(await response.json()).choices[0];
        if (!choice) break;
        const m = choice.message;
        if (m.content) yield { type: 'text', delta: m.content };
        if (!m.tool_calls?.length) {
          if (choice.finish_reason !== 'stop' || !m.content) break;
          signal.throwIfAborted();
          c.lastOkAt = new Date().toISOString();
          c.rejected = false;
          c.until = 0;
          this.#save(c);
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
          messages.push({ role: 'tool', tool_call_id: call.id, content: text.slice(0, 32000) });
        }
      }
    } catch {
      /* Never log credentials, prompt fragments or remote responses. */
    }
    yield { type: 'error', reason: 'failed', detail: 'API-Lauf nicht abgeschlossen' };
  }
}

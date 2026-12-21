import type { Providers } from './agent/api-provider.js';
import type { Mcp } from './mcp.js';
import { catalog as mcpCatalog } from './mcp-catalog.js';
import {
  rpcMethods,
  type RpcMethod,
  type RpcResults,
  type ToolInfo,
  type UsageWindow,
} from '@jarvos/schema';
import type { z } from 'zod';
import { searchPast, summarizeSearch } from './agent/history-search.js';
import type { AgentProvider } from './agent/provider.js';
import type { Access } from './access.js';
import type { ClaudeAccount } from './account.js';
import type { Approvals } from './approvals.js';
import type { Vault } from './vault.js';
import type { Connectors } from './connectors/connectors.js';
import type { Jobs } from './jobs.js';
import type { ChatService } from './agent/chat.js';
import type { ClaudeLogin } from './claude-login.js';
import { hatchingAgenda, startHatching } from './hatching.js';
import type { Journal } from './journal.js';
import { pillars, type Knowledge } from './knowledge.js';
import type { SkillCatalog } from './skill-catalog.js';
import type { Skills } from './skills.js';
import type { Speech } from './speech.js';
import type { Migration } from './agent/migration.js';
import type { Proactive } from './proactive.js';
import { findSettings } from './settings.js';
import type { Store } from './store.js';
import { isVisible, removeOwned } from './visibility.js';
import type { Workspace } from './workspace.js';

/** Fehler, die auf eine ungültige Anfrage zurückgehen und dem Client gezeigt werden dürfen. */
export class RpcError extends Error {}

export interface RpcContext {
  store: Store;
  knowledge: Knowledge;
  journal: Journal;
  provider: AgentProvider;
  skills: Skills;
  catalog: SkillCatalog;
  migration: Migration;
  approvals: Approvals;
  jobs: Jobs;
  vault: Vault;
  connectors: Connectors;
  mcp?: Mcp;
  /** Die Werkzeuge des Agenten mit ihrer Herkunft. */
  tools: readonly ToolInfo[];
  chat: ChatService;
  proactive: Proactive;
  account: ClaudeAccount;
  providers?: Providers;
  /** Liest die Kontingente des Abos; `null`, wenn sie nicht zu bekommen sind. */
  usage: () => Promise<UsageWindow[] | null>;
  /** Setzt Jarv-OS auf Werkseinstellungen zurück: Daten löschen und neu starten. */
  reset: () => Promise<void>;
  login: ClaudeLogin;
  access: Access;
  /** Fehlt, wenn kein Arbeitsplatz eingerichtet ist. */
  workspace?: Workspace | undefined;
  speech?: Speech | undefined;
}

/** Wer fragt: die Sitzung der Verbindung, über die die Anfrage kam. */
export interface Caller {
  sessionId: string;
  accountId: string;
}

type Handlers = {
  [M in RpcMethod]: (
    params: z.output<(typeof rpcMethods)[M]>,
    caller: Caller,
  ) => RpcResults[M] | Promise<RpcResults[M]>;
};

export function finishRemovals({
  access,
  connectors,
  vault,
  migration,
  knowledge,
  store,
}: Pick<RpcContext, 'access' | 'connectors' | 'vault' | 'migration' | 'knowledge' | 'store'>) {
  access.finishRemovals((id) => {
    migration.moves.forget(id);
    connectors.forget(id);
    vault.forget(id);
    knowledge.forget(id);
    removeOwned(store, id);
  });
}

function createHandlers({
  store,
  knowledge,
  journal,
  provider,
  skills,
  catalog,
  migration,
  approvals,
  jobs,
  vault,
  connectors,
  mcp,
  tools,
  chat,
  proactive,
  account,
  providers,
  usage,
  reset,
  login,
  access,
  workspace,
  speech,
}: RpcContext): Handlers {
  const requireVisible = (id: string, accountId: string): void => {
    const object = store.get(id);
    if (!object || !isVisible(store, object, accountId)) throw new RpcError('Nicht gefunden.');
  };
  const requireWorkspace = (): Workspace => {
    if (!workspace) throw new RpcError('Es ist kein Arbeitsplatz eingerichtet.');
    return workspace;
  };
  return {
    'history.search': ({ query }, { accountId }) => searchPast(store, journal, query, accountId),
    'history.summarize': ({ query, language }, { accountId }) =>
      summarizeSearch(
        provider,
        searchPast(store, journal, query, accountId),
        query,
        accountId,
        language,
      ),
    'decisions.list': (_, { accountId }) => knowledge.decisions(accountId),
    'decisions.delete': ({ id }, { accountId }) => {
      knowledge.deleteDecision(accountId, id);
      return null;
    },
    'triggers.run': ({ id }, { accountId }) => {
      requireVisible(id, accountId);
      if (!proactive.runNow(id)) throw new RpcError('Auslöser gerade nicht startbereit.');
      return null;
    },
    'triggers.rotateWebhook': ({ id }, { accountId }) => {
      requireVisible(id, accountId);
      if (store.get(id)?.kind !== 'webhook') throw new RpcError('Webhook nicht gefunden.');
      proactive.rotateWebhook(id);
      return null;
    },
    // Den Charakter teilen sich alle; das Wissen über den Nutzer gehört der fragenden Person
    'memory.read': ({ pillar }, { accountId }) => ({
      content: knowledge.read(pillar, accountId),
      limit: pillars[pillar].limit,
    }),
    'memory.write': ({ pillar, content, expected }, { accountId }) => {
      if (expected !== undefined && knowledge.read(pillar, accountId) !== expected)
        throw new RpcError('Inzwischen geändert. Entwurf sichern und aktuellen Stand vergleichen.');
      knowledge.write(pillar, content, accountId);
      return null;
    },
    'journal.list': ({ before, limit }) => journal.list({ before, limit }),
    'journal.search': ({ query }) => journal.search(query, 50),
    'mcp.catalog': ({ query }) => mcpCatalog(query),
    'mcp.list': (_, c) => mcp?.list(c.accountId) ?? [],
    'mcp.add': async (input, c) => {
      if (!mcp) throw new RpcError('MCP nicht aktiv.');
      return await mcp.add(c.accountId, input);
    },
    'mcp.change': async ({ id, action }, c) => {
      if (!mcp) throw new RpcError('MCP nicht aktiv.');
      await mcp.change(c.accountId, id, action);
      return null;
    },
    'skills.list': () => skills.list(),
    'skills.read': ({ name }) => skills.read(name),
    'skills.write': ({ name, description, body }) => {
      skills.write(name, description, body);
      return null;
    },
    'skills.delete': ({ name }) => {
      skills.delete(name);
      return null;
    },
    'skills.catalog': () => catalog.list(),
    'skills.catalogRead': ({ source, name }) => catalog.read(source, name),
    'skills.adopt': async ({ source, name }) => {
      await catalog.adopt(source, name);
      return null;
    },
    'migration.open': ({ chats }, { accountId }) => {
      if (
        !findSettings(store)?.data.advanced &&
        access.people().find((p) => p.id === accountId)?.onboarded !== false
      )
        throw new RpcError('Umzug nur beim Einrichten oder im erweiterten Modus verfügbar.');
      return migration.moves.open(accountId, chats);
    },
    'migration.review': ({ id, accept }, { accountId }) =>
      migration.moves.review(accountId, id, accept),
    'migration.status': (_, { accountId }) => migration.moves.status(accountId),
    'migration.cancel': (_, { accountId }) => migration.moves.cancel(accountId),
    'migration.finish': (_, { accountId }) => migration.moves.finish(accountId),
    'tools.list': () => [...tools],
    'approvals.decide': ({ id, decision }, { accountId }) => {
      requireVisible(id, accountId);
      approvals.decide(id, decision);
      return null;
    },
    'jobs.stop': ({ id }, { accountId }) => {
      requireVisible(id, accountId);
      jobs.stop(id);
      return null;
    },
    'vault.list': (_params, { accountId }) => vault.list(accountId),
    'vault.save': (input, { accountId }) => vault.save(accountId, input),
    'vault.delete': ({ id }, { accountId }) => {
      vault.remove(accountId, id);
      return null;
    },
    'vault.reveal': ({ id }, { accountId }) => ({ secret: vault.reveal(accountId, id) }),
    'vault.answer': ({ id, secret, username }, { accountId }) => {
      vault.answer(accountId, id, secret, username);
      return null;
    },
    'connectors.available': () => connectors.available(),
    'connectors.google': ({ origin }, { accountId }) => ({
      url: connectors.startGoogle(accountId, origin),
    }),
    'connectors.microsoft': (_params, { accountId }) => connectors.startMicrosoft(accountId),
    'connectors.icloud': async ({ username, password }, { accountId }) => {
      await connectors.connectICloud(accountId, username, password);
      return null;
    },
    'connectors.remove': ({ id }, { accountId }) => {
      connectors.remove(accountId, id);
      return null;
    },
    'chat.stop': ({ conversationId }, { accountId }) => {
      requireVisible(conversationId, accountId);
      chat.stop(conversationId);
      return null;
    },
    'chat.retry': ({ messageId }, { accountId }) => {
      requireVisible(messageId, accountId);
      chat.retry(messageId);
      return null;
    },
    'account.provider.start': (input) => {
      if (!providers) throw new RpcError('KI-Anbieter nicht verfügbar.');
      return providers.logins.start(input);
    },
    'account.provider.finish': ({ id, cancel }) => {
      if (!providers) throw new RpcError('KI-Anbieter nicht verfügbar.');
      return providers.finish(id, cancel);
    },
    'account.api': (input) => {
      if (!providers) throw new RpcError('API nicht aktiv.');
      return providers.configure(input);
    },
    'account.status': () => providers?.status() ?? account.status(),
    'account.connect': async ({ token }) => {
      const result = await account.connect(token);
      if (providers?.api) await providers.configure(null);
      return result;
    },
    'account.login.start': async () => ({ url: await login.start() }),
    'account.login.finish': async ({ code }) => {
      const result = await login.finish(code);
      if (providers?.api) await providers.configure(null);
      return result;
    },
    'account.login.pending': () => ({ url: login.pending() }),
    'account.check': () => account.check(),
    'account.disconnect': () => account.disconnect(),
    'account.usage': () => usage(),
    'people.list': (_, { accountId }) => access.people(accountId),
    'people.create': () => {
      throw new RpcError('Jarv-OS unterstützt ein Konto pro Installation.');
    },
    'people.remove': () => {
      throw new RpcError('Verwende den Werksreset, um das Konto zu entfernen.');
    },
    'people.setRole': () => {
      throw new RpcError('Jarv-OS unterstützt ein Konto pro Installation.');
    },
    'people.invite': () => {
      throw new RpcError('Melde weitere Geräte mit demselben Konto an.');
    },
    'system.reset': async (_, { accountId }) => {
      if (!access.isAdmin(accountId)) throw new RpcError('Das dürfen nur Administratoren.');
      await reset();
      return null;
    },
    'profile.write': () => {
      throw new RpcError('Persönliche Angaben stehen unter Gedächtnis → Über dich.');
    },
    'onboarding.finish': (_, { accountId }) => access.finishOnboarding(accountId),
    'onboarding.hatch': ({ language }, { accountId }) => {
      const { state } = providers?.status() ?? account.status();
      if (state === 'missing' || state === 'rejected') {
        throw new RpcError('Kein KI-Anbieter verbunden.');
      }
      const first = !access.people().some((p) => p.id !== accountId && p.onboarded);
      return startHatching(store, chat.ensureMain(accountId), {
        agenda: hatchingAgenda(first),
        language,
      });
    },
    'access.sessions': (_, { sessionId, accountId }) => access.sessions(accountId, sessionId),
    'access.revoke': ({ id }, { accountId }) => {
      access.revoke(id, accountId);
      return null;
    },
    'access.changePassword': async ({ current, next }, { sessionId, accountId }) => {
      await access.changePassword(accountId, current, next, sessionId);
      return null;
    },
    'speech.status': () => speech?.status() ?? { recognition: 'missing', synthesis: 'missing' },
    'workspace.status': () => workspace?.status() ?? { state: 'missing', home: null },
    'workspace.browser': () => workspace?.browserView() ?? null,
    'workspace.history': () => workspace?.history() ?? [],
    'workspace.list': ({ path }) => requireWorkspace().list(path),
    'workspace.read': ({ path }) => requireWorkspace().read(path),
    'workspace.write': async ({ path, content, expected }) => {
      await requireWorkspace().write(path, content, expected);
      return null;
    },
    'workspace.mkdir': async ({ path }) => {
      await requireWorkspace().mkdir(path);
      return null;
    },
    'workspace.delete': async ({ path }) => {
      await requireWorkspace().remove(path);
      return null;
    },
  };
}

/** Prüft die Parameter einer Anfrage und führt sie aus. */
export function createRpcHandler(context: RpcContext) {
  const handlers = createHandlers(context);
  return async <M extends RpcMethod>(
    method: M,
    params: unknown,
    caller: Caller,
  ): Promise<RpcResults[M]> => {
    if (context.access.resetRequired && method !== 'people.list' && method !== 'system.reset') {
      throw new RpcError('Ein Werksreset ist erforderlich.');
    }
    const parsed = rpcMethods[method].safeParse(params ?? {});
    if (!parsed.success) throw new RpcError(parsed.error.issues[0]?.message ?? 'Ungültig');
    const handler = handlers[method] as (
      p: unknown,
      c: Caller,
    ) => RpcResults[M] | Promise<RpcResults[M]>;
    return await handler(parsed.data, caller);
  };
}

export type RpcHandler = ReturnType<typeof createRpcHandler>;

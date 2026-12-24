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
import type { Meter } from './consumption.js';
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
import type { RemoteLink } from './remote.js';
import { sendReport } from './reports.js';
import { findSettings } from './settings.js';
import type { Store } from './store.js';
import type { System } from './system.js';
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
  meter: Meter;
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
  /** Fehlt, wenn Jarv-OS nur als Container läuft. */
  system?: System | undefined;
  remote: RemoteLink;
  /** Die Adresse des Projekt-Servers; fehlt, wenn keiner eingerichtet ist. */
  relayUrl?: string | undefined;
}

type Handlers = {
  [M in RpcMethod]: (
    params: z.output<(typeof rpcMethods)[M]>,
    /** Die Sitzung der Verbindung, über die die Anfrage kam. */
    sessionId: string,
  ) => RpcResults[M] | Promise<RpcResults[M]>;
};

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
  meter,
  reset,
  login,
  access,
  workspace,
  speech,
  system,
  remote,
  relayUrl,
}: RpcContext): Handlers {
  const requireObject = (id: string): void => {
    if (!store.get(id)) throw new RpcError('Nicht gefunden.');
  };
  const requireWorkspace = (): Workspace => {
    if (!workspace) throw new RpcError('Es ist kein Arbeitsplatz eingerichtet.');
    return workspace;
  };
  const requireProvider = (): void => {
    const { state } = providers?.status() ?? account.status();
    if (state === 'missing' || state === 'rejected')
      throw new RpcError('Kein KI-Anbieter verbunden.');
  };
  return {
    'history.search': ({ query }) => searchPast(store, journal, query),
    'history.summarize': ({ query, language }) =>
      summarizeSearch(provider, searchPast(store, journal, query), query, language),
    'decisions.list': () => knowledge.decisions(),
    'decisions.delete': ({ id }) => {
      knowledge.deleteDecision(id);
      return null;
    },
    'triggers.run': ({ id }) => {
      requireObject(id);
      if (!proactive.runNow(id)) throw new RpcError('Auslöser gerade nicht startbereit.');
      return null;
    },
    'triggers.rotateWebhook': ({ id }) => {
      requireObject(id);
      if (store.get(id)?.kind !== 'webhook') throw new RpcError('Webhook nicht gefunden.');
      proactive.rotateWebhook(id);
      return null;
    },
    'memory.read': ({ pillar }) => ({
      content: knowledge.read(pillar),
      limit: pillars[pillar].limit,
    }),
    'memory.write': ({ pillar, content, expected }) => {
      if (expected !== undefined && knowledge.read(pillar) !== expected)
        throw new RpcError('Inzwischen geändert. Entwurf sichern und aktuellen Stand vergleichen.');
      knowledge.write(pillar, content);
      return null;
    },
    'mcp.catalog': ({ query }) => mcpCatalog(query),
    'mcp.list': () => mcp?.list() ?? [],
    'mcp.add': async (input) => {
      if (!mcp) throw new RpcError('MCP nicht aktiv.');
      return await mcp.add(input);
    },
    'mcp.change': async ({ id, action }) => {
      if (!mcp) throw new RpcError('MCP nicht aktiv.');
      await mcp.change(id, action);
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
    'migration.open': ({ chats }) => {
      if (!findSettings(store)?.data.advanced && access.current().onboarded)
        throw new RpcError('Import nur beim Einrichten oder im erweiterten Modus verfügbar.');
      requireProvider();
      return migration.moves.open(chats);
    },
    'migration.review': ({ id, accept }) => migration.moves.review(id, accept),
    'migration.status': () => migration.moves.status(),
    'migration.cancel': () => migration.moves.cancel(),
    'migration.finish': () => migration.moves.finish(),
    'tools.list': () => [...tools],
    'approvals.decide': ({ id, decision }) => {
      requireObject(id);
      approvals.decide(id, decision);
      return null;
    },
    'jobs.stop': ({ id }) => {
      requireObject(id);
      jobs.stop(id);
      return null;
    },
    'vault.list': () => vault.list(),
    'vault.save': (input) => vault.save(input),
    'vault.delete': ({ id }) => {
      vault.remove(id);
      return null;
    },
    'vault.reveal': ({ id, label }) => ({
      secret: vault.reveal(id, label),
    }),
    'vault.answer': ({ id, values }) => {
      vault.answer(id, values);
      return null;
    },
    'connectors.available': () => connectors.available(),
    'connectors.google': ({ origin }) => ({
      url: connectors.startGoogle(origin),
    }),
    'connectors.microsoft': () => connectors.startMicrosoft(),
    'connectors.icloud': async ({ username, password }) => {
      await connectors.connectICloud(username, password);
      return null;
    },
    'connectors.remove': ({ id }) => {
      connectors.remove(id);
      return null;
    },
    'chat.history': ({ conversationId, before, until }) =>
      store.history(conversationId, before, until),
    'chat.stop': ({ conversationId }) => {
      requireObject(conversationId);
      chat.stop(conversationId);
      return null;
    },
    'consumption.read': ({ days }) => meter.read(days),
    'chat.insert': ({ conversationId }) => {
      requireObject(conversationId);
      chat.insert(conversationId);
      return null;
    },
    'chat.retry': ({ messageId }) => {
      requireObject(messageId);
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
    'account.switch': ({ provider }) => {
      if (!providers) throw new RpcError('API nicht aktiv.');
      return providers.switchTo(provider);
    },
    'account.status': () => providers?.status() ?? account.status(),
    'account.connect': async ({ token }) => {
      const result = await account.connect(token);
      providers?.switchTo('claude');
      return result;
    },
    'account.login.start': async () => ({ url: await login.start() }),
    'account.login.finish': async ({ code }) => {
      const result = await login.finish(code);
      providers?.switchTo('claude');
      return result;
    },
    'account.login.pending': () => ({ url: login.pending() }),
    'account.check': () => account.check(),
    'account.disconnect': () => providers?.disconnect() ?? account.disconnect(),
    'account.usage': () => usage(),
    'access.current': () => access.current(),
    'system.reset': async () => {
      await reset();
      return null;
    },
    'remote.status': ({ local }) => remote.status(local),
    'report.send': (report) => sendReport(relayUrl, report),
    'system.status': () => system?.status() ?? null,
    'system.update': ({ request }) => {
      if (!system) throw new RpcError('Jarv-OS läuft hier nicht als Betriebssystem.');
      system.request(request);
      return null;
    },
    'onboarding.finish': () => {
      access.finishOnboarding();
      return null;
    },
    'onboarding.hatch': ({ language }) => {
      requireProvider();
      const { applied, open } = migration.moves.status();
      return startHatching(store, chat.ensureMain(), {
        agenda: hatchingAgenda(),
        language,
        ...(applied ? { imported: { open: open ?? '' } } : {}),
      });
    },
    'access.sessions': (_, sessionId) => access.sessions(sessionId),
    'access.revoke': ({ id }) => {
      access.revoke(id);
      return null;
    },
    'access.changePassword': async ({ current, next }, sessionId) => {
      await access.changePassword(current, next, sessionId);
      return null;
    },
    'speech.status': () => speech?.status() ?? { recognition: 'missing', synthesis: 'missing' },
    'workspace.status': () => workspace?.status() ?? { state: 'missing', home: null },
    'workspace.browser': () => workspace?.browserView() ?? null,
    'workspace.history': () => workspace?.history() ?? [],
    'workspace.list': ({ path }) => requireWorkspace().list(path),
    'workspace.read': ({ path }) => requireWorkspace().read(path),
    'workspace.pdf': ({ path, page }) => requireWorkspace().pdf(path, page),
    'programs.list': () => workspace?.programs() ?? { system: [], installed: [] },
    'programs.search': ({ query }) => requireWorkspace().searchPackages(query),
    // Die Antwort kommt sofort; ob es klappt, zeigt das Terminal, und die Liste lädt danach neu.
    'programs.install': ({ name }) => {
      requireWorkspace()
        .installProgram('apt', name)
        .catch((error: unknown) => {
          console.warn(`Installation von ${name} fehlgeschlagen`, error);
        });
      return null;
    },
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
    sessionId: string,
  ): Promise<RpcResults[M]> => {
    if (context.access.resetRequired && method !== 'access.current' && method !== 'system.reset') {
      throw new RpcError('Ein Werksreset ist erforderlich.');
    }
    const parsed = rpcMethods[method].safeParse(params ?? {});
    if (!parsed.success) throw new RpcError(parsed.error.issues[0]?.message ?? 'Ungültig');
    const handler = handlers[method] as (
      p: unknown,
      session: string,
    ) => RpcResults[M] | Promise<RpcResults[M]>;
    return await handler(parsed.data, sessionId);
  };
}

export type RpcHandler = ReturnType<typeof createRpcHandler>;

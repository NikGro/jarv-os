import { rpcMethods, type RpcMethod, type RpcResults } from '@jarvos/schema';
import { encodeInvite } from '@jarvos/tunnel';
import type { z } from 'zod';
import type { Access } from './access.js';
import type { ClaudeAccount } from './account.js';
import type { ChatService } from './agent/chat.js';
import type { Journal } from './journal.js';
import { pillars, type Knowledge } from './knowledge.js';
import type { Notebook } from './notebook.js';
import type { Notifications } from './notifications.js';
import type { RemoteLink } from './remote.js';
import type { Speech } from './speech.js';
import type { Workspace } from './workspace.js';

/** Fehler, die auf eine ungültige Anfrage zurückgehen und dem Client gezeigt werden dürfen. */
export class RpcError extends Error {}

export interface RpcContext {
  knowledge: Knowledge;
  journal: Journal;
  notebook: Notebook;
  chat: ChatService;
  account: ClaudeAccount;
  access: Access;
  notifications: Notifications;
  remote: RemoteLink;
  /** Fehlt, wenn kein Arbeitsplatz eingerichtet ist. */
  workspace?: Workspace | undefined;
  speech?: Speech | undefined;
}

/** Wer fragt: die Sitzung der Verbindung, über die die Anfrage kam. */
export interface Caller {
  sessionId: string;
}

type Handlers = {
  [M in RpcMethod]: (
    params: z.output<(typeof rpcMethods)[M]>,
    caller: Caller,
  ) => RpcResults[M] | Promise<RpcResults[M]>;
};

function createHandlers({
  knowledge,
  journal,
  notebook,
  chat,
  account,
  access,
  notifications,
  remote,
  workspace,
  speech,
}: RpcContext): Handlers {
  const requireWorkspace = (): Workspace => {
    if (!workspace) throw new RpcError('Es ist kein Arbeitsplatz eingerichtet.');
    return workspace;
  };
  return {
    'memory.read': ({ pillar }) => ({
      content: knowledge.read(pillar),
      limit: pillars[pillar].limit,
    }),
    'memory.write': ({ pillar, content }) => {
      knowledge.write(pillar, content);
      return null;
    },
    'journal.list': ({ before, limit }) => journal.list({ before, limit }),
    'journal.search': ({ query }) => journal.search(query, 50),
    'notebook.list': () => notebook.list('', true),
    'notebook.read': ({ path }) => notebook.read(path),
    'notebook.write': ({ path, content }) => {
      notebook.write(path, content);
      return null;
    },
    'notebook.delete': ({ path }) => {
      notebook.delete(path);
      return null;
    },
    'notebook.search': ({ query }) => notebook.search(query, 100),
    'chat.stop': ({ conversationId }) => {
      chat.stop(conversationId);
      return null;
    },
    'chat.retry': ({ messageId }) => {
      chat.retry(messageId);
      return null;
    },
    'account.status': () => account.status(),
    'account.connect': ({ token }) => account.connect(token),
    'account.check': () => account.check(),
    'account.disconnect': () => account.disconnect(),
    'access.sessions': (_, { sessionId }) => access.sessions(sessionId),
    'access.revoke': ({ id }) => {
      access.revoke(id);
      return null;
    },
    'access.changePassword': async ({ current, next }, { sessionId }) => {
      await access.changePassword(current, next, sessionId);
      return null;
    },
    'notifications.markRead': ({ ids }) => {
      notifications.markRead(ids);
      return null;
    },
    'remote.status': () => remote.status(),
    'remote.invite': ({ local }) => {
      const { relay } = remote.status();
      if (!local && !relay) {
        throw new RpcError('Ohne Projekt-Server lässt sich die App nur im Heimnetz koppeln.');
      }
      const { code, expiresAt } = access.createPairingCode();
      return { link: encodeInvite({ publicKey: remote.publicKey, code, local, relay }), expiresAt };
    },
    'speech.status': () => speech?.status() ?? { recognition: 'missing', synthesis: 'missing' },
    'workspace.status': () => workspace?.status() ?? { state: 'missing', home: null },
    'workspace.list': ({ path }) => requireWorkspace().list(path),
    'workspace.read': ({ path }) => requireWorkspace().read(path),
    'workspace.write': async ({ path, content }) => {
      await requireWorkspace().write(path, content);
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

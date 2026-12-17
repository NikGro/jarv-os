import {
  parsePointer,
  pointer,
  type Action,
  type JarvObject,
  type PatchOperation,
} from '@jarvos/schema';
import { ActionError, type Store } from './store.js';

/**
 * Wer was sieht: Gespräche gehören einer Person, mit ihren Nachrichten und
 * Benachrichtigungen. Gespräche ohne Besitzer und alle anderen Objekte sehen alle.
 */
export function isVisible(store: Store, object: JarvObject, accountId: string): boolean {
  switch (object.kind) {
    case 'conversation': {
      const { owner } = (object as JarvObject<'conversation'>).data;
      return owner === null || owner === accountId;
    }
    case 'message':
      return conversationVisible(
        store,
        (object as JarvObject<'message'>).data.conversationId,
        accountId,
      );
    case 'notification': {
      const { conversationId } = (object as JarvObject<'notification'>).data;
      return conversationId === null || conversationVisible(store, conversationId, accountId);
    }
    default:
      return true;
  }
}

function conversationVisible(store: Store, id: string, accountId: string): boolean {
  const conversation = store.get(id);
  return conversation !== undefined && isVisible(store, conversation, accountId);
}

/**
 * Prüft eine Aktion einer Person: Fremde Gespräche bleiben unberührt, und neue Gespräche
 * gehören immer der Person, die sie anlegt.
 */
export function ownAction(store: Store, action: Action, accountId: string): Action {
  if (action.type === 'object.create') {
    if (action.kind === 'conversation') {
      const data = typeof action.data === 'object' && action.data !== null ? action.data : {};
      return { ...action, data: { ...data, owner: accountId } };
    }
    if (action.kind === 'message') {
      const { conversationId } = (action.data ?? {}) as { conversationId?: unknown };
      if (
        typeof conversationId === 'string' &&
        !conversationVisible(store, conversationId, accountId)
      ) {
        throw new ActionError('Gespräch nicht gefunden.');
      }
    }
    return action;
  }
  const object = store.get(action.id);
  if (object && !isVisible(store, object, accountId)) {
    throw new ActionError('Objekt nicht gefunden.');
  }
  if (action.type === 'object.update' && 'owner' in action.changes) {
    const { owner: _owner, ...changes } = action.changes;
    return { ...action, changes };
  }
  return action;
}

/**
 * Filtert die Änderungen für eine Verbindung. `known` sind die Objekte, die sie schon
 * kennt; wird ein bekanntes Objekt unsichtbar, bekommt sie ein Entfernen.
 */
export function visibleOps(
  store: Store,
  ops: readonly PatchOperation[],
  accountId: string,
  known: Set<string>,
): PatchOperation[] {
  const result: PatchOperation[] = [];
  for (const op of ops) {
    const [id, ...rest] = parsePointer(op.path);
    if (id === undefined) continue;
    if (op.op === 'remove' && rest.length === 0) {
      if (known.delete(id)) result.push(op);
      continue;
    }
    const object = store.get(id);
    if (object && isVisible(store, object, accountId)) {
      known.add(id);
      result.push(op);
    } else if (known.delete(id)) {
      result.push({ op: 'remove', path: pointer(id) });
    }
  }
  return result;
}

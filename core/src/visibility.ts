import {
  parsePointer,
  pointer,
  type Action,
  type ClientObject,
  type JarvObject,
  type ObjectKind,
  type PatchOperation,
} from '@jarvos/schema';
import { ActionError, type Store } from './store.js';

/** Objektarten, die einer Person gehören können. */
const ownable = new Set<ObjectKind>([
  'conversation',
  'task',
  'schedule',
  'webhook',
  'watcher',
  'secret_request',
  'connector',
]);

type Owned = JarvObject<
  'conversation' | 'task' | 'schedule' | 'webhook' | 'watcher' | 'secret_request' | 'connector'
>;

function isOwned(object: JarvObject): object is Owned {
  return ownable.has(object.kind);
}

/**
 * Wer was sieht: Gespräche, Aufgaben, Auslöser (Zeit, Webhook, Skript), Bitten um
 * ein Passwort und Verbindungen gehören einer Person; Nachrichten, Rückfragen und Jobs folgen ihrem Gespräch. Was niemandem gehört,
 * sehen alle, ebenso Wesen und Einstellungen.
 */
export function isVisible(store: Store, object: JarvObject, accountId: string): boolean {
  if (isOwned(object)) {
    const { owner } = object.data;
    return owner === null || owner === accountId;
  }
  switch (object.kind) {
    case 'message':
    case 'approval':
    case 'file':
    case 'job':
      return conversationVisible(
        store,
        (object as JarvObject<'message' | 'approval' | 'file' | 'job'>).data.conversationId,
        accountId,
      );
    default:
      return true;
  }
}

function conversationVisible(store: Store, id: string, accountId: string): boolean {
  const conversation = store.get(id);
  return conversation !== undefined && isVisible(store, conversation, accountId);
}

/** Was nur der Core an einem Objekt festlegt, nie eine Person über eine Aktion. */
const systemFields = ['owner', 'kind', 'state', 'error', 'sessionId'];

/**
 * Prüft eine Aktion einer Person: Fremdes bleibt unberührt, Neues gehört immer der Person,
 * die es anlegt, und den Hauptchat legt nur der Core an. Gelöscht wird er nie.
 */
export function ownAction(store: Store, action: Action, accountId: string): Action {
  // Rückfragen, Passwort-Bitten und Jobs legt nur der Core an; bedient werden sie über ihre RPCs.
  const kind = action.type === 'object.create' ? action.kind : store.get(action.id)?.kind;
  if (kind === 'approval') throw new ActionError('Rückfragen beantwortet man über ihre Knöpfe.');
  if (kind === 'secret_request') {
    throw new ActionError('Passwörter gibt man im Feld der Bitte ein.');
  }
  if (kind === 'file') throw new ActionError('Dateien bietet nur der Agent an.');
  if (kind === 'job') throw new ActionError('Hintergrundarbeit stoppt man über ihren Knopf.');
  if (kind === 'connector') throw new ActionError('Verbindungen richtet man über ihre Knöpfe ein.');
  if (action.type === 'object.create') {
    if (ownable.has(action.kind)) {
      const data = typeof action.data === 'object' && action.data !== null ? action.data : {};
      const extra = action.kind === 'conversation' ? { kind: 'project', sessionId: null } : {};
      return { ...action, data: { ...data, ...extra, owner: accountId } };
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
  if (action.type === 'object.delete' && object && isMain(object)) {
    throw new ActionError('Der Hauptchat bleibt immer.');
  }
  if (action.type === 'object.update') {
    const changes = Object.fromEntries(
      Object.entries(action.changes).filter(([key]) => !systemFields.includes(key)),
    );
    return { ...action, changes };
  }
  return action;
}

function isMain(object: JarvObject): boolean {
  return (
    object.kind === 'conversation' && (object as JarvObject<'conversation'>).data.kind === 'main'
  );
}

/**
 * Gibt allem, was noch niemandem gehört (aus der Zeit vor den Konten), einen Besitzer.
 * Danach sieht jede Person nur noch ihr Eigenes.
 */
export function claimUnowned(store: Store, accountId: string): void {
  for (const object of Object.values(store.objects)) {
    if (isOwned(object) && object.data.owner === null) {
      store.dispatch(
        { type: 'object.update', id: object.id, changes: { owner: accountId } },
        'system',
      );
    }
  }
}

/** Löscht alles, was einer Person gehört, deren Konto entfernt wurde. */
export function removeOwned(store: Store, accountId: string): void {
  for (const object of Object.values(store.objects)) {
    if (isOwned(object) && object.data.owner === accountId && store.get(object.id)) {
      store.dispatch({ type: 'object.delete', id: object.id }, 'system');
    }
  }
}

export function clientObject(object: JarvObject): ClientObject {
  if (!isOwned(object)) return object;
  const data = { ...object.data };
  Reflect.deleteProperty(data, 'owner');
  return { ...object, data };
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
      if (!known.has(id) || !rest.length) {
        result.push({
          op: known.has(id) ? 'replace' : 'add',
          path: pointer(id),
          value: clientObject(object),
        });
        known.add(id);
      } else if (rest[0] === 'data' && rest[1] === 'owner') {
        continue;
      } else if (rest.length === 1 && rest[0] === 'data' && op.op !== 'remove') {
        result.push({ ...op, value: clientObject(object).data });
      } else result.push(op);
    } else if (known.delete(id)) {
      result.push({ op: 'remove', path: pointer(id) });
    }
  }
  return result;
}

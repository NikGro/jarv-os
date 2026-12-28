import type { Action, JarvObject, ObjectData, ObjectKind } from '@jarvos/schema';
import { ActionError, type Store } from './store.js';

/** Was nur der Core an einem Objekt festlegt, nie die Person über eine Aktion. */
const systemFields = ['kind', 'state', 'error', 'sessionId'];

/** Objekte, die nur der Core anlegt und ändert; bedient werden sie über ihre Knöpfe. */
const reserved: Partial<Record<ObjectKind, string>> = {
  approval: 'Rückfragen beantwortet man über ihre Knöpfe.',
  secret_request: 'Passwörter gibt man im Feld der Bitte ein.',
  file: 'Dateien bietet nur der Agent an.',
  job: 'Hintergrundarbeit stoppt man über ihren Knopf.',
  connector: 'Verbindungen richtet man über ihre Knöpfe ein.',
};

/**
 * Prüft eine Aktion aus der Oberfläche. Den Hauptchat legt nur der Core an; er bleibt immer.
 * Eine Nachricht an den Agenten, der im Gespräch gerade arbeitet (`busy`), kommt in Wartestellung.
 */
export function userAction(
  store: Store,
  action: Action,
  busy: (conversationId: string) => boolean = () => false,
): Action {
  const object = action.type === 'object.create' ? undefined : store.get(action.id);
  const kind = action.type === 'object.create' ? action.kind : object?.kind;
  const reason = kind && reserved[kind];
  if (reason) throw new ActionError(reason);
  switch (action.type) {
    case 'object.create': {
      if (action.kind === 'waiting_message')
        throw new ActionError('In Wartestellung kommen Nachrichten von selbst.');
      if (action.kind === 'message') {
        const { role, conversationId, text, context } = action.data as Partial<
          ObjectData<'message'>
        >;
        if (role !== 'user')
          throw new ActionError('Nur eigene Nachrichten können gesendet werden.');
        if (context?.quote) {
          const original = store.get(context.quote.id) as JarvObject<'message'> | undefined;
          if (
            original?.kind !== 'message' ||
            original.data.conversationId !== conversationId ||
            original.data.role !== context.quote.role ||
            original.data.text.slice(0, 600) !== context.quote.text
          )
            throw new ActionError('Bezugsnachricht nicht verfügbar.');
        }
        return conversationId && busy(conversationId)
          ? { ...action, kind: 'waiting_message', data: { conversationId, text, context } }
          : { ...action, data: { conversationId, role, text, context } };
      }
      if (action.kind !== 'conversation') return action;
      const data = typeof action.data === 'object' && action.data !== null ? action.data : {};
      return { ...action, data: { ...data, kind: 'project', sessionId: null } };
    }
    case 'object.update': {
      if (
        object?.kind === 'message' &&
        (object as JarvObject<'message'>).data.fileRequest &&
        action.changes.fileRequestIgnored === true &&
        Object.keys(action.changes).length === 1
      )
        return { ...action, changes: { fileRequestIgnored: true } };
      if (object?.kind === 'message' || object?.kind === 'waiting_message')
        throw new ActionError('Gesendete Nachrichten bleiben unverändert.');
      const changes = Object.fromEntries(
        Object.entries(action.changes).filter(([key]) => !systemFields.includes(key)),
      );
      return { ...action, changes };
    }
    case 'object.delete':
      if (
        object?.kind === 'conversation' &&
        (object as JarvObject<'conversation'>).data.kind === 'main'
      )
        throw new ActionError('Der Hauptchat bleibt immer.');
      return action;
  }
}

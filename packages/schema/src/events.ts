import type { Actor } from './actions.js';
import type { JarvObject, ObjectId } from './objects.js';

/** Ein Eintrag im Event-Log. `seq` ist fortlaufend und eindeutig. */
export type JarvEvent =
  | { seq: number; at: string; actor: Actor; type: 'object.created'; object: JarvObject }
  | { seq: number; at: string; actor: Actor; type: 'object.updated'; object: JarvObject }
  | { seq: number; at: string; actor: Actor; type: 'object.deleted'; id: ObjectId };

/** Ein Event, bevor das Log ihm eine `seq` zuweist. */
export type NewEvent = JarvEvent extends infer E
  ? E extends JarvEvent
    ? Omit<E, 'seq'>
    : never
  : never;

import { z } from 'zod';

/** Kennung eines Objekts. */
export const ObjectId = z.string().min(1);
export type ObjectId = z.infer<typeof ObjectId>;

/** Inhalt einer Aufgabe. */
export const TaskData = z.object({
  title: z.string().trim().min(1).max(500),
  done: z.boolean().default(false),
  due: z.iso.date().nullable().default(null),
  assignee: z.enum(['user', 'agent']).default('user'),
  notes: z.string().max(5000).default(''),
});

/** Ein Eintrag einer Liste. */
export const ListItem = z.object({
  id: ObjectId,
  text: z.string().trim().min(1).max(500),
  done: z.boolean().default(false),
});

/** Inhalt einer Liste (z. B. Einkaufsliste). */
export const ListData = z.object({
  title: z.string().trim().min(1).max(200),
  items: z.array(ListItem).default([]),
});

/** Das Wesen: Name des Agenten und Grundfarbe, aus der die Akzentfarbe entsteht. */
export const CreatureData = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});

/** Über welchen Kanal ein Gespräch läuft. */
export const Channel = z.enum(['web']);
export type Channel = z.infer<typeof Channel>;

/** Ein Gespräch. `sessionId` verbindet es mit der Sitzung des Agenten. */
export const ConversationData = z.object({
  title: z.string().max(200).default(''),
  channel: Channel.default('web'),
  sessionId: z.string().nullable().default(null),
});

/** Warum eine Antwort des Agenten fehlgeschlagen ist. Die Oberfläche übersetzt den Code. */
export const MessageError = z.enum(['not_connected', 'failed']);
export type MessageError = z.infer<typeof MessageError>;

/** Höchstzahl an Auswahlknöpfen unter einer Antwort. */
export const MAX_CHOICES = 6;

/** Woran der Agent gerade ist, solange eine Antwort läuft. */
export const ReplyPhase = z.enum(['thinking', 'working', 'writing']);
export type ReplyPhase = z.infer<typeof ReplyPhase>;

/**
 * Gesten, mit denen das Wesen während einer Antwort zeigt, wie es läuft:
 * eine Idee, zustimmendes Nicken, Kopfschütteln (verrannt, klappt nicht), Stirnrunzeln.
 */
export const Gesture = z.enum(['idea', 'nod', 'headshake', 'puzzled']);
export type Gesture = z.infer<typeof Gesture>;

/** Höchstzahl an Gesten in einer Antwort. */
export const MAX_GESTURES = 40;

/**
 * Eine Nachricht in einem Gespräch. Antworten des Agenten werden live fortgeschrieben.
 * `tools` nennt die benutzten Werkzeuge, `attachments` verweist auf Objekte, die als
 * Live-Widget unter der Antwort erscheinen, `choices` sind Antworten zum Antippen.
 * `phase` und `gestures` steuern das Wesen, solange die Antwort entsteht.
 */
export const MessageData = z.object({
  conversationId: ObjectId,
  role: z.enum(['user', 'agent']),
  text: z.string().max(100_000),
  status: z.enum(['streaming', 'done', 'stopped', 'error']).default('done'),
  error: MessageError.nullable().default(null),
  tools: z.array(z.string().max(100)).default([]),
  attachments: z.array(ObjectId).default([]),
  choices: z.array(z.string().trim().min(1).max(200)).max(MAX_CHOICES).default([]),
  phase: ReplyPhase.nullable().default(null),
  gestures: z.array(Gesture).max(MAX_GESTURES).default([]),
});

/** Alle Objektarten mit ihrem Inhalt. Neue Arten werden nur hier ergänzt. */
export const objectKinds = {
  task: TaskData,
  list: ListData,
  creature: CreatureData,
  conversation: ConversationData,
  message: MessageData,
} as const;

export type ObjectKind = keyof typeof objectKinds;
export type ObjectData<K extends ObjectKind = ObjectKind> = z.output<(typeof objectKinds)[K]>;

export const ObjectKindSchema = z.enum(Object.keys(objectKinds) as [ObjectKind, ...ObjectKind[]]);

/** Ein gespeichertes Objekt mit Metadaten. */
export interface JarvObject<K extends ObjectKind = ObjectKind> {
  id: ObjectId;
  kind: K;
  rev: number;
  createdAt: string;
  updatedAt: string;
  data: ObjectData<K>;
}

/** Alle Objekte, nach Kennung. Das ist der Zustand, den Clients spiegeln. */
export type ObjectMap = Record<ObjectId, JarvObject>;

/** Prüft und vervollständigt den Inhalt eines Objekts. */
export function parseObjectData<K extends ObjectKind>(kind: K, data: unknown): ObjectData<K> {
  return objectKinds[kind].parse(data) as ObjectData<K>;
}

/** Erzeugt eine zufällige Kennung. Funktioniert auch ohne sicheren Kontext (http im Heimnetz). */
export function createId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

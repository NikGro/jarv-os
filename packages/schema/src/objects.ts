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

/** Alle Objektarten mit ihrem Inhalt. Neue Arten werden nur hier ergänzt. */
export const objectKinds = {
  task: TaskData,
  list: ListData,
  creature: CreatureData,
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

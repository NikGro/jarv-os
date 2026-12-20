import type { Gesture, MessageError, ModelRole } from '@jarvos/schema';
import type { z } from 'zod';

/** Was ein Werkzeug während eines Laufs an der Antwort ergänzen kann. */
export interface RunContext {
  external?: boolean;
  /** Der Wortlaut der aktuellen Nutzernachricht, falls die Person diesen Lauf begonnen hat. */
  userMessage?: string;
  /** Speichert die Herkunft, bevor ein Werkzeug Fremdinhalte liefern kann. */
  markExternal?(): void;
  /** Nur für genau einen geprüften Werkzeugaufruf. */
  approvedCommands?: ReadonlySet<string>;
  /** Das Konto der Person, mit der der Agent spricht; `null` in Gesprächen für alle. */
  person: string | null;
  /** Das Gespräch, in dem der Lauf antwortet. */
  conversationId: string;
  /** Endet, wenn der Lauf gestoppt wird. */
  signal: AbortSignal;
  /** Zeigt ein Objekt als Live-Widget unter der Antwort. */
  attach(objectId: string): void;
  /** Bietet Antworten zum Antippen an. */
  offerChoices(choices: string[]): void;
  /** Lässt das Wesen eine Geste zeigen. */
  gesture(gesture: Gesture): void;
}

/** Ein Werkzeug, das der Agent aufrufen kann. Unabhängig vom Modell-Anbieter beschrieben. */
export interface AgentTool<Shape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  description: string;
  input: Shape;
  /** Erscheint nicht unter den benutzten Werkzeugen der Antwort (z. B. Gesten). */
  silent?: boolean;
  /** Die Ausgabe kann Inhalte aus dem Arbeitsplatz oder von externen Quellen enthalten. */
  external?: boolean;
  run: (args: z.infer<z.ZodObject<Shape>>, context: RunContext) => string | Promise<string>;
}

export interface AgentRunInput {
  prompt: string;
  systemPrompt: string;
  /** Sitzung, die fortgesetzt wird; `null` beginnt eine neue. */
  sessionId: string | null;
  tools: readonly AgentTool[];
  context: RunContext;
  signal?: AbortSignal;
  /** Welches Modell arbeitet; ohne Angabe der Hauptagent. */
  model?: ModelRole;
  /** Ein einzelner Lauf ohne Sitzung zum Fortsetzen und ohne Helfer, z. B. für Wächter. */
  standalone?: boolean;
}

/** Was ein Lauf des Agenten liefert, während er arbeitet. */
export type AgentOutput =
  | { type: 'text'; delta: string }
  /** Der Agent beginnt nachzudenken. */
  | { type: 'thinking' }
  /** Der Agent beginnt, ein Werkzeug zu benutzen. */
  | { type: 'tool'; name: string }
  /** Werkzeuge haben geantwortet; `ok` ist falsch, wenn eines fehlgeschlagen ist. */
  | { type: 'tool_result'; ok: boolean }
  /** Ein Subagent übernimmt einen Teil der Arbeit, meldet, woran er ist, und endet. */
  | { type: 'subagent_started'; id: string; title: string; prompt: string }
  | { type: 'subagent_progress'; id: string; text: string }
  | { type: 'subagent_ended'; id: string; state: 'done' | 'failed' | 'stopped'; summary: string }
  | { type: 'done'; sessionId: string }
  | { type: 'error'; reason: MessageError; detail: string };

/** Anbindung an ein Modell. Zum Start nur Claude über Claude Code, später auch API-Keys. */
export interface AgentProvider {
  run(input: AgentRunInput): AsyncIterable<AgentOutput>;
}

/** Hilft beim Definieren eines Werkzeugs mit sauber abgeleiteten Typen. */
export function defineTool<Shape extends z.ZodRawShape>(tool: AgentTool<Shape>): AgentTool {
  return tool as unknown as AgentTool;
}

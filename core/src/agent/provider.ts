import type { MessageError } from '@jarvos/schema';
import type { z } from 'zod';

/** Ein Werkzeug, das der Agent aufrufen kann. Unabhängig vom Modell-Anbieter beschrieben. */
export interface AgentTool<Shape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  description: string;
  input: Shape;
  run: (args: z.infer<z.ZodObject<Shape>>) => string | Promise<string>;
}

export interface AgentRunInput {
  prompt: string;
  systemPrompt: string;
  /** Sitzung, die fortgesetzt wird; `null` beginnt eine neue. */
  sessionId: string | null;
  tools: readonly AgentTool[];
  signal?: AbortSignal;
}

/** Was ein Lauf des Agenten liefert, während er arbeitet. */
export type AgentOutput =
  | { type: 'text'; delta: string }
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

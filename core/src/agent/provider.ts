import type { ConsumptionPurpose, Gesture, MessageError, ModelRole } from '@jarvos/schema';
import type { z } from 'zod';

/** Was ein Werkzeug während eines Laufs an der Antwort ergänzen kann. */
export interface RunContext {
  /** Der Wortlaut der aktuellen Nutzernachricht, falls die Person diesen Lauf begonnen hat. */
  userMessage?: string;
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
  /** Zeigt etwas in der Antwort; was der Agent davor schrieb, bleibt Teil von ihr. */
  inline?: boolean;
  run: (args: z.infer<z.ZodObject<Shape>>, context: RunContext) => string | Promise<string>;
}

/** Der wechselnde Stand der Umgebung zu einer Nachricht: Überschrift → Inhalt. */
export type Situation = Record<string, string>;

export const SITUATION_TITLE = '[Current state from Jarv-OS]';

/** Stellt den Stand der Umgebung vor die Nachricht; ohne `sections` bleibt sie, wie sie ist. */
export function withSituation(prompt: string, sections: Situation = {}): string {
  const lines = Object.entries(sections).map(([title, body]) => `${title}:\n${body}`);
  return lines.length ? `${SITUATION_TITLE}\n${lines.join('\n')}\n[Message]\n${prompt}` : prompt;
}

/** Nachrichten, die die Person in einen laufenden Lauf einschiebt. */
export interface Insertions {
  /** Ruft `listener` mit jeder Nachricht, auch mit denen, die schon da sind. */
  listen(listener: (text: string) => void): void;
  /** Der Agent hat alles Gemeldete gelesen: Ab hier antwortet er darauf. Sagt, ob etwas offen war. */
  accept(): boolean;
}

export interface AgentRunInput {
  prompt: string;
  /** Bleibt über einen Verlauf möglichst gleich, damit der Prompt-Cache greift. */
  systemPrompt: string;
  /** Was sich von Nachricht zu Nachricht ändert. */
  situation?: Situation;
  /** Sitzung, die fortgesetzt wird; `null` beginnt eine neue. */
  sessionId: string | null;
  tools: readonly AgentTool[];
  context: RunContext;
  signal?: AbortSignal;
  /** Welches Modell arbeitet; ohne Angabe der Hauptagent. */
  model?: ModelRole;
  /** Wofür der Lauf arbeitet; danach wird der Verbrauch aufgeschlüsselt. */
  purpose: ConsumptionPurpose;
  insertions?: Insertions;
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

/** Der Rahmen eines Laufs, hinter dem keine Antwort im Chat steht. */
export function backgroundContext(conversationId: string, signal: AbortSignal): RunContext {
  return {
    conversationId,
    signal,
    attach: () => undefined,
    offerChoices: () => undefined,
    gesture: () => undefined,
  };
}

export interface BackgroundRun {
  purpose: ConsumptionPurpose;
  systemPrompt: string;
  prompt: string;
  signal: AbortSignal;
  conversationId?: string;
  tools?: readonly AgentTool[];
  model?: ModelRole;
  /** Ersetzt den stillen Rahmen, etwa um Freigaben zu zeigen. */
  context?: RunContext;
}

/**
 * Ein eigenständiger Lauf im Hintergrund, etwa für einen Wächter: ohne Sitzung und, wenn nicht
 * anders gewünscht, mit dem schnellen Modell. Gibt den Text zurück, bei Fehlern oder Abbruch `null`.
 */
export async function runInBackground(
  provider: AgentProvider,
  {
    purpose,
    systemPrompt,
    prompt,
    signal,
    conversationId = '',
    tools = [],
    model = 'fast',
    context = backgroundContext(conversationId, signal),
  }: BackgroundRun,
): Promise<string | null> {
  let text = '';
  try {
    for await (const output of provider.run({
      prompt,
      systemPrompt,
      purpose,
      sessionId: null,
      standalone: true,
      tools,
      context,
      signal,
      model,
    })) {
      if (output.type === 'text') text += output.delta;
      if (output.type === 'done') return signal.aborted ? null : text.trim();
      if (output.type === 'error') {
        console.error(`Lauf „${purpose}“ fehlgeschlagen (${output.reason}): ${output.detail}`);
        return null;
      }
    }
  } catch (error) {
    if (!signal.aborted) console.error(`Lauf „${purpose}“ abgebrochen`, error);
  }
  return null;
}

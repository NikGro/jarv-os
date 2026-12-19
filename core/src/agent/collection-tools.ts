import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Workspace } from '../workspace.js';
import type { AgentTool } from './provider.js';

/** So viel Ausgabe eines Werkzeugs bekommt der Agent höchstens. */
const OUTPUT_LIMIT = 20_000;

const Parameter = z.object({
  type: z.enum(['string', 'number', 'boolean']),
  description: z.string().min(1).max(500),
  optional: z.boolean().default(false),
});

/** Die Beschreibung eines Werkzeugs der Sammlung in `tools/<ordner>/tool.json`. */
export const CollectionToolDefinition = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{2,50}$/),
  description: z.string().min(10).max(2000),
  input: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,40}$/), Parameter).default({}),
  timeoutSeconds: z.number().int().min(1).max(600).default(120),
});
export type CollectionToolDefinition = z.infer<typeof CollectionToolDefinition>;

export interface CollectionTool extends CollectionToolDefinition {
  /** Das Skript, das im Arbeitsplatz läuft. */
  script: string;
}

/**
 * Liest die Werkzeug-Sammlung: jeder Ordner mit `tool.json` und `run.sh`. Was sich nicht
 * lesen lässt oder einen vergebenen Namen trägt, fehlt mit einer Warnung im Log.
 */
export function loadCollection(dir: string, taken: ReadonlySet<string>): CollectionTool[] {
  if (!existsSync(dir)) return [];
  const names = new Set(taken);
  const tools: CollectionTool[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = join(dir, entry.name);
    try {
      const definition = CollectionToolDefinition.parse(
        JSON.parse(readFileSync(join(folder, 'tool.json'), 'utf8')),
      );
      if (names.has(definition.name)) throw new Error(`Der Name ${definition.name} ist vergeben.`);
      names.add(definition.name);
      tools.push({ ...definition, script: readFileSync(join(folder, 'run.sh'), 'utf8') });
    } catch (error) {
      console.warn(`Werkzeug in tools/${entry.name} übersprungen:`, error);
    }
  }
  return tools.sort((a, b) => a.name.localeCompare(b.name));
}

function shapeOf(input: CollectionToolDefinition['input']): z.ZodRawShape {
  return Object.fromEntries(
    Object.entries(input).map(([name, { type, description, optional }]) => {
      const base =
        type === 'string' ? z.string().max(10_000) : type === 'number' ? z.number() : z.boolean();
      const described = base.describe(description);
      return [name, optional ? described.optional() : described];
    }),
  );
}

/**
 * Macht die Werkzeuge der Sammlung zu Werkzeugen des Agenten. Sie laufen im Arbeitsplatz:
 * jede Eingabe als Umgebungsvariable `JARVOS_INPUT_<NAME>`, alle zusammen als JSON in
 * `JARVOS_INPUT`. Was das Skript ausgibt, ist die Antwort.
 */
export function createCollectionTools(
  tools: readonly CollectionTool[],
  workspace: Workspace,
): AgentTool[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    external: true,
    input: shapeOf(tool.input),
    run: async (args: Record<string, unknown>) => {
      const env: Record<string, string> = { JARVOS_INPUT: JSON.stringify(args) };
      for (const [name, value] of Object.entries(args)) {
        if (value !== undefined)
          env[`JARVOS_INPUT_${name.toUpperCase()}`] =
            typeof value === 'string' ? value : JSON.stringify(value);
      }
      const result = await workspace.exec(tool.script, {
        env,
        timeoutMs: tool.timeoutSeconds * 1000,
      });
      const output = result.stdout.trim().slice(0, OUTPUT_LIMIT);
      if (result.timedOut) return `Timed out after ${String(tool.timeoutSeconds)} s.\n${output}`;
      if (result.exitCode !== 0) {
        return `Failed (exit ${String(result.exitCode)}): ${result.stderr.trim().slice(-2000)}`;
      }
      return output || 'Done, no output.';
    },
  }));
}

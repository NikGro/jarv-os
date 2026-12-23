import { z } from 'zod';
import type { SkillCatalog } from '../skill-catalog.js';
import { defineTool, type AgentTool } from './provider.js';

/** Wo die Person Skills aus dem Katalog übernimmt. */
export const CATALOG_LINK = '#workspace/skills/catalog';
/** So viele Treffer bekommt das Modell höchstens. */
const RESULT_LIMIT = 20;

/**
 * Der Skill-Katalog für den Agenten: Er kann darin suchen und Skills empfehlen. Übernehmen
 * kann nur die Person selbst, damit kein fremder Skill ohne ihr Wissen dazukommt.
 */
export function createCatalogTools(catalog: SkillCatalog): AgentTool[] {
  return [
    defineTool({
      name: 'search_skill_catalog',
      description: `Search the curated skill catalogs (Anthropic and OpenAI, open Agent Skills format) for ready-made skills, e.g. for PDFs, spreadsheets or presentations. Use it when a task would profit from a skill you do not have. You cannot adopt skills yourself: recommend one and link the user to [Skills & Tools → Catalog](${CATALOG_LINK}), where they can read and adopt it. Never copy a catalog skill by hand.`,
      input: {
        query: z.string().trim().max(200).optional().describe('Words to look for; empty lists all'),
      },
      run: async ({ query }) => {
        const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        const matches = (await catalog.list()).filter((skill) => {
          const text = `${skill.name} ${skill.description}`.toLowerCase();
          return words.every((word) => text.includes(word));
        });
        if (!matches.length) return 'No matching skills in the catalogs.';
        return JSON.stringify(
          matches
            .slice(0, RESULT_LIMIT)
            .map(({ source, name, description, state }) => ({ source, name, description, state })),
        );
      },
    }),
  ];
}

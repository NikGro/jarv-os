import type { ToolInfo } from '@jarvos/schema';

/** Die eingebauten Werkzeuge des Agenten, zusammengefasst nach dem, wofür sie da sind. */
const groups = [
  ['browser', /^browser_/],
  ['web', /^Web/],
  ['computer', /_(command|process|program|files?)$/],
  ['ssh', /^ssh$/],
  ['ocr', /^read_image_text$/],
  ['accounts', /calendar|event|mail|draft|reminder/],
  ['vault', /vault|secret/],
  ['triggers', /schedule|webhook|trigger/],
  ['tasks', /task|project|object/],
  ['memory', /memory|history|character|decision/],
  ['skills', /skill/],
] as const;

export type SystemToolGroup = (typeof groups)[number][0] | 'other';

/** Welche Gruppen es gibt; was keine eigene hat, steht unter „Weiteres“. */
export function systemToolGroups(tools: readonly ToolInfo[]): SystemToolGroup[] {
  const found = new Set<SystemToolGroup>(
    tools.map(({ name }) => groups.find(([, pattern]) => pattern.test(name))?.[0] ?? 'other'),
  );
  return [...groups.map(([id]) => id), 'other' as const].filter((id) => found.has(id));
}

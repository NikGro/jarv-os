import {
  Repeat,
  SKILL_BODY_LIMIT,
  SkillDescription,
  SkillName,
  WATCHER_COMMAND_LIMIT,
  WORKSPACE_TEXT_LIMIT,
  Pillar,
  type MoveChange,
  type MoveTrigger,
} from '@jarvos/schema';
import { z } from 'zod';
import { pillars, type Knowledge } from '../knowledge.js';
import type { MoveFile, MoveRound } from '../moves.js';
import type { Skills } from '../skills.js';
import { defineTool, type AgentTool } from './provider.js';
import { RUN } from './tools.js';

/** So viele Zeichen gibt ein Aufruf zurück. */
const PAGE = 30_000;
/** So viele Zeichen liest ein Durchgang; danach beginnt ein neuer mit frischem Kontext. */
const ROUND = 150_000;
const MATCHES = 40;
const EXCERPT = 300;

/** Ein Skill als Vergleichswert; leer, wenn es ihn nicht gibt. */
export function skillVersion(skills: Skills, name: string): string {
  if (!skills.list().some((item) => item.name === name)) return '';
  const { description, body } = skills.read(name);
  return `${description}\n\n${body}`;
}

/**
 * Die Werkzeuge des Import-Helfers: Er liest nur die übertragenen Dateien und legt nur
 * Vorschläge an. Auf das Gerät, das Netz oder laufende Auslöser hat er keinen Zugriff.
 */
export function createMigrationTools(
  { files, chats, positions, changes, moved }: MoveRound,
  { knowledge, skills }: { knowledge: Knowledge; skills: Skills },
): AgentTool[] {
  let budget = ROUND;
  const find = (name: string): MoveFile => {
    const file = files.find((item) => item.name === name);
    if (!file) throw new Error(`No file named "${name}" in this import.`);
    return file;
  };
  /** Ersetzt einen früheren Vorschlag für dasselbe Ziel. */
  const propose = (change: MoveChange, same: (other: MoveChange) => boolean): string => {
    const index = changes.findIndex(same);
    if (index >= 0) changes.splice(index, 1);
    changes.push(change);
    return 'Added to the proposals';
  };

  return [
    defineTool({
      name: 'read_import',
      description: `Read a transferred text file, up to ${String(PAGE)} characters per call. Continue a longer file with the offset it names.`,
      input: { name: z.string(), offset: z.number().int().min(0).default(0) },
      run: ({ name, offset }) => {
        const { text, size } = find(name);
        if (text === null)
          return `"${name}" is not text (${String(size)} bytes). It can still go along with a skill.`;
        if (budget <= 0)
          return 'This round has read enough. Save what is still missing as proposals and end; the next round continues with the remaining files.';
        const end = Math.min(text.length, offset + Math.min(PAGE, budget));
        budget -= end - offset;
        if (offset <= (positions[name] ?? 0)) {
          positions[name] = Math.max(positions[name] ?? 0, end);
          moved();
        }
        const rest = end < text.length ? `\n\n(continues at offset ${String(end)})` : '';
        return text.slice(offset, end) + rest;
      },
    }),
    defineTool({
      name: 'search_import',
      description:
        'Find a word or phrase in all transferred texts. Returns file, offset and excerpt, so you can read only the relevant part of long files.',
      input: { query: z.string().trim().min(2).max(200) },
      run: ({ query }) => {
        const needle = query.toLowerCase();
        const hits: string[] = [];
        for (const { name, text } of files) {
          const lower = text?.toLowerCase() ?? '';
          for (
            let at = lower.indexOf(needle);
            at >= 0 && hits.length < MATCHES;
            at = lower.indexOf(needle, at + EXCERPT)
          ) {
            const from = Math.max(0, at - EXCERPT / 3);
            const excerpt = (text ?? '').slice(from, from + EXCERPT).replace(/\s+/g, ' ');
            hits.push(`${name} @${String(from)}: ${excerpt}`);
          }
        }
        return hits.join('\n') || 'Nothing found';
      },
    }),
    defineTool({
      name: 'finish_files',
      description:
        'Mark files as done that need no (further) reading, e.g. logs, caches, or a long transcript you have sampled enough.',
      input: { names: z.array(z.string()).min(1) },
      run: ({ names }) => {
        for (const name of names) positions[name] = find(name).text?.length ?? 0;
        moved();
        return 'Marked as done';
      },
    }),
    defineTool({
      name: 'propose_memory',
      description: `Propose the complete new text of one memory. user: the most important facts about the person (max. ${String(pillars.user.limit)} characters). character: your personality and tone (max. ${String(pillars.character.limit)}). memory: short facts about the environment, conventions and lessons (max. ${String(pillars.memory.limit)}). Replaces your earlier proposal for the same memory, so always write the whole text.`,
      input: { area: Pillar, content: z.string().trim().min(1) },
      run: ({ area, content }) => {
        const { limit } = pillars[area];
        if (content.length > limit)
          throw new Error(
            `Too long: ${String(content.length)} of ${String(limit)} characters. Condense it and put details into a note.`,
          );
        const previous = knowledge.read(area).trim();
        return propose({ kind: area, content, previous }, (other) => other.kind === area);
      },
    }),
    defineTool({
      name: 'propose_note',
      description:
        'Propose a Markdown note in the workspace for knowledge too detailed for the memories: projects, people, devices, how things are set up. One note per topic; writing the same path again replaces it.',
      input: {
        path: z
          .string()
          .regex(/^[\p{L}\p{N} _-]+(\/[\p{L}\p{N} _-]+)*\.md$/u)
          .max(200)
          .describe('Relative path, e.g. "projekte/garten.md"'),
        content: z.string().trim().min(1).max(WORKSPACE_TEXT_LIMIT),
      },
      run: ({ path, content }) =>
        propose(
          { kind: 'note', path, content },
          (other) => other.kind === 'note' && other.path === path,
        ),
    }),
    defineTool({
      name: 'read_skill',
      description: 'Read a skill that already exists in Jarv-OS.',
      input: { name: SkillName },
      run: ({ name }) => skillVersion(skills, name) || 'No such skill',
    }),
    defineTool({
      name: 'propose_skill',
      description:
        'Propose a skill in the open Agent Skills format. The description says when to use it, the instructions how, step by step. Keep the original instructions as complete as possible and adapt only what differs in Jarv-OS. List the transferred files that belong to it, such as scripts and templates; they are stored next to it unchanged.',
      input: {
        name: SkillName.describe('lowercase-with-hyphens'),
        description: SkillDescription,
        instructions: z.string().trim().min(1).max(SKILL_BODY_LIMIT).describe('Markdown'),
        files: z
          .array(
            z.object({
              from: z.string().describe('Name of the transferred file'),
              path: z
                .string()
                .regex(/^[^/\\:.][^\\:]*$/)
                .refine((path) => !path.split('/').includes('..') && path !== 'SKILL.md')
                .describe('Path inside the skill folder, e.g. "scripts/run.sh"'),
            }),
          )
          .default([]),
      },
      run: ({ name, description, instructions, files: attached }) => {
        for (const { from } of attached) find(from);
        const previous = skillVersion(skills, name);
        return propose(
          { kind: 'skill', name, description, instructions, files: attached, previous },
          (other) => other.kind === 'skill' && other.name === name,
        );
      },
    }),
    defineTool({
      name: 'propose_trigger',
      description:
        'Propose a trigger for each automation of the old assistant. It arrives paused; the person switches it on. schedule: starts at a time (needs repeat). webhook: another system calls a URL. watcher: a long-running command whose output lines are events (needs command). Rewrite the run script for Jarv-OS instead of copying it.',
      input: {
        type: z.enum(['schedule', 'webhook', 'watcher']),
        title: z.string().trim().min(1).max(200).describe('Short name without the interval'),
        repeat: Repeat.optional().describe(
          '{type:"once",at} | {type:"daily",time:"HH:MM",days:[0-6, 0=Sunday]} | {type:"interval",minutes} | {type:"cron",expression}',
        ),
        command: z.string().trim().min(1).max(WATCHER_COMMAND_LIMIT).optional(),
        run: RUN,
      },
      run: ({ type, title, repeat, command, run }) => {
        let trigger: MoveTrigger;
        if (type === 'schedule') {
          if (!repeat) throw new Error('A schedule needs repeat.');
          trigger = { type, title, repeat, run };
        } else if (type === 'watcher') {
          if (!command) throw new Error('A watcher needs command.');
          trigger = { type, title, command, run };
        } else trigger = { type, title, run };
        return propose(
          { kind: 'trigger', trigger },
          (other) => other.kind === 'trigger' && other.trigger.title === title,
        );
      },
    }),
    ...(chats
      ? [
          defineTool({
            name: 'propose_journal_entry',
            description:
              'Propose one past conversation worth remembering for the searchable archive.',
            input: {
              topic: z.string().trim().min(1).max(200),
              summary: z.string().trim().min(1).max(600).describe('A few sentences, with the date'),
              details: z.string().max(20_000).default(''),
            },
            run: ({ topic, summary, details }) =>
              propose(
                { kind: 'journal', topic, summary, details },
                (other) =>
                  other.kind === 'journal' && other.topic === topic && other.summary === summary,
              ),
          }),
        ]
      : []),
  ];
}

import { searchPast } from './history-search.js';
import {
  Gesture,
  HatchingTopic,
  MAX_CHOICES,
  Repeat,
  SKILL_BODY_LIMIT,
  SkillDescription,
  SkillName,
  TaskStatus,
  EVENT_COMMAND,
  PROMPT_COMMAND,
  TRIGGER_RUN_LIMIT,
  WATCHER_COMMAND_LIMIT,
  type JarvObject,
  type ObjectKind,
} from '@jarvos/schema';
import { z } from 'zod';
import { checkHatchingTopic } from '../hatching.js';
import type { Approvals } from '../approvals.js';
import type { Journal } from '../journal.js';
import type { Knowledge } from '../knowledge.js';
import type { Skills } from '../skills.js';
import type { Store } from '../store.js';
import { isVisible } from '../visibility.js';
import { approve } from './approve.js';
import { defineTool, type AgentTool, type RunContext } from './provider.js';

/** Der Ablauf, den jeder Auslöser startet, wenn er anschlägt. */
const RUN = z
  .string()
  .trim()
  .min(1)
  .max(TRIGGER_RUN_LIMIT)
  .describe(
    `What happens when the trigger fires: a bash script you design freely, run in your home with the event content (webhook body, new output lines, empty for schedules) in $JARVOS_PAYLOAD. Only \`${PROMPT_COMMAND} "task" ["data"]\` wakes you: it puts the task, written for yourself, as an event in your chat, with the data (default: $JARVOS_PAYLOAD) attached. Call it any number of times or not at all: filter first (\`[ -n "$x" ] || exit 0\`), wait (\`sleep 1200\`, lost on a restart), fetch, compare with state in a file, and only then prompt. For new items from a service you watch for the user (e.g. mail or messages through a skill), call \`${EVENT_COMMAND} ["items"]\` (default: $JARVOS_PAYLOAD) instead: the event watcher checks them against the user's rules and wakes you only for what matters, like for the connected accounts. Its other output stays in the workspace; a non-zero exit shows as the trigger's error. Simplest form: \`${PROMPT_COMMAND} "Give the morning briefing"\`. Test parts with run_command first.`,
  );

/** Alles, worauf die Werkzeuge zugreifen. */
export interface ToolContext {
  compact?: (content: string, limit: number, context: RunContext) => Promise<string>;
  summarize?: (
    hits: ReturnType<typeof searchPast>,
    query: string,
    owner: string,
  ) => Promise<string | null>;
  store: Store;
  knowledge: Knowledge;
  journal: Journal;
  skills: Skills;
  approvals: Approvals;
}

/**
 * Die nativen Jarv-OS-Werkzeuge. Sie verändern Objekte nur über Aktionen,
 * damit jede Änderung im Event-Log steht und sofort auf allen Geräten erscheint.
 * Beschreibungen sind englisch, weil sie sich an das Modell richten.
 */
export function createTools({
  store,
  knowledge,
  journal,
  skills,
  approvals,
  summarize,
  compact,
}: ToolContext): AgentTool[] {
  const dispatch = (action: Parameters<Store['dispatch']>[0]): string =>
    store.dispatch(action, 'agent').id;
  /** Was die Person im Gespräch sehen darf; in Gesprächen für alle ist es alles. */
  const visible = (object: JarvObject, { person }: RunContext): boolean =>
    person === null || isVisible(store, object, person);
  /** Ein Objekt dieser Arten, das die Person sieht; sonst gibt es es für den Agenten nicht. */
  const find = (id: string, kinds: readonly ObjectKind[], context: RunContext): JarvObject => {
    const object = store.get(id);
    if (!object || !kinds.includes(object.kind) || !visible(object, context)) {
      throw new Error(`No ${kinds.join(' or ')} with id ${id}`);
    }
    return object;
  };
  /** Ein neuer Ablauf braucht die Freigabe; ohne gibt es die Erklärung für das Modell. */
  const approveRun = (run: string | undefined, context: RunContext) =>
    run === undefined ? null : approve(approvals, run, context);

  return [
    ...interactionTools(),
    ...taskTools(),
    ...triggerTools(),
    ...objectTools(),
    ...knowledgeTools(),
  ];
  function interactionTools(): AgentTool[] {
    return [
      defineTool({
        name: 'read_objects',
        description:
          'List Jarv-OS objects (tasks and triggers: schedule = time trigger, webhook, watcher = script trigger) with their ids. Call this before changing existing objects.',
        input: {
          kind: z
            .enum(['task', 'schedule', 'webhook', 'watcher'])
            .optional()
            .describe('Only objects of this kind'),
        },
        run: ({ kind }, context) => {
          const readable = kind ? [kind] : (['task', 'schedule', 'webhook', 'watcher'] as const);
          const objects = readable
            .flatMap((readKind) => store.byKind(readKind))
            .filter((o) => visible(o, context))
            .map(({ id, kind: k, data }) => ({ id, kind: k, data }));
          return JSON.stringify(objects);
        },
      }),
      defineTool({
        name: 'show_objects',
        description:
          'Show tasks as live, interactive cards below your reply, e.g. when the user asks what is open. Objects you create or change are shown automatically.',
        input: { ids: z.array(z.string()).min(1).max(10) },
        run: ({ ids }, context) => {
          for (const id of ids) context.attach(find(id, ['task', 'schedule'], context).id);
          return 'Shown';
        },
      }),
      defineTool({
        name: 'gesture',
        silent: true,
        description:
          'Let your creature avatar react while you work, so the user sees how it is going: "idea" when you have a good idea or found the solution, "nod" when something worked or you agree, "headshake" when you realize an approach is wrong or something did not work, "puzzled" when something is unclear or surprising. Use it only at real turning points, at most a few times per reply, ideally in parallel with your other tool calls. Never mention it in your text.',
        input: { gesture: Gesture },
        run: ({ gesture }, context) => {
          context.gesture(gesture);
          return 'Shown';
        },
      }),
      defineTool({
        name: 'offer_choices',
        description: `Offer up to ${String(MAX_CHOICES)} short answers the user can tap below your reply, e.g. options to pick from or yes/no. Tapping one sends it as the user's next message.`,
        input: { choices: z.array(z.string().min(1).max(200)).min(2).max(MAX_CHOICES) },
        run: ({ choices }, context) => {
          context.offerChoices(choices);
          return 'Choices shown';
        },
      }),
    ];
  }

  function taskTools(): AgentTool[] {
    return [
      defineTool({
        name: 'create_task',
        description:
          'Create a task in the Jarv-OS task list. Open tasks come back to you through the task watcher until they are done.',
        input: {
          title: z.string().describe('Short, actionable title'),
          notes: z.string().optional().describe('Details, links or steps'),
          status: TaskStatus.optional().describe(
            'Open, paused or closed. A paused task waits for an explicit restart.',
          ),
        },
        run: (data, context) => {
          const id = dispatch({
            type: 'object.create',
            kind: 'task',
            data: { ...data, owner: context.person },
          });
          context.attach(id);
          return `Created task ${id}`;
        },
      }),
      defineTool({
        name: 'update_task',
        description: 'Update the title, content or status of a task.',
        input: {
          id: z.string(),
          title: z.string().optional(),
          notes: z.string().optional(),
          status: TaskStatus.optional().describe(
            'Open, paused or closed. A paused task waits for an explicit restart.',
          ),
        },
        run: ({ id, ...changes }, context) => {
          find(id, ['task'], context);
          dispatch({ type: 'object.update', id, changes });
          context.attach(id);
          return 'Task updated';
        },
      }),
    ];
  }

  function triggerTools(): AgentTool[] {
    return [
      defineTool({
        name: 'create_schedule',
        description:
          'Time trigger: at the given time its run script starts. Use it for reminders, briefings, recurring checks and every follow-up you promise. Times are in the user\'s time zone; "once" takes an ISO date-time with offset.',
        input: {
          title: z.string().describe('Short name shown under Triggers, e.g. "Morning briefing"'),
          repeat: Repeat.describe(
            '{type:"once",at} | {type:"daily",time:"HH:MM",days:[0-6, 0=Sunday]} | {type:"interval",minutes}',
          ),
          taskId: z.string().optional().describe('For a one-time task continuation, the task ID.'),
          run: RUN,
        },
        run: async (data, context) => {
          if (data.taskId) find(data.taskId, ['task'], context);
          const refused = await approveRun(data.run, context);
          if (refused) return refused;
          const id = dispatch({
            type: 'object.create',
            kind: 'schedule',
            data: { ...data, owner: context.person },
          });
          return `Created schedule ${id}`;
        },
      }),
      defineTool({
        name: 'update_schedule',
        description: 'Change, pause or resume a time trigger.',
        input: {
          id: z.string(),
          title: z.string().optional(),
          repeat: Repeat.optional(),
          run: RUN.optional(),
          enabled: z.boolean().optional(),
        },
        run: async ({ id, ...changes }, context) => {
          find(id, ['schedule'], context);
          const refused = await approveRun(changes.run, context);
          if (refused) return refused;
          dispatch({ type: 'object.update', id, changes });
          return 'Schedule updated';
        },
      }),
      defineTool({
        name: 'create_webhook',
        description:
          'Webhook trigger: another system that can call a URL starts its run script, e.g. a Home Assistant automation ("night mode ended", "washing machine done"), a CI pipeline or a form. The POST body is the payload. Prefer this over polling whenever the other side can push.',
        input: {
          title: z.string().describe('Short name shown under Triggers, e.g. "Night mode ended"'),
          run: RUN,
        },
        run: async (data, context) => {
          const refused = await approveRun(data.run, context);
          if (refused) return refused;
          const id = dispatch({
            type: 'object.create',
            kind: 'webhook',
            data: { ...data, owner: context.person },
          });
          const webhook = find(id, ['webhook'], context) as JarvObject<'webhook'>;
          return `Created webhook ${id}. The other system calls POST /hooks/${id}?key=${webhook.data.key} on the Jarv-OS address. The user can copy the full URL under Triggers; tell them where to put it.`;
        },
      }),
      defineTool({
        name: 'update_webhook',
        description: 'Change, pause or resume a webhook trigger.',
        input: {
          id: z.string(),
          title: z.string().optional(),
          run: RUN.optional(),
          enabled: z.boolean().optional(),
        },
        run: async ({ id, ...changes }, context) => {
          find(id, ['webhook'], context);
          const refused = await approveRun(changes.run, context);
          if (refused) return refused;
          dispatch({ type: 'object.update', id, changes });
          return 'Webhook updated';
        },
      }),
      defineTool({
        name: 'create_script_trigger',
        description: `Script trigger: a long-running command in your workspace whose output lines are events, e.g. \`docker events --filter event=die\` or \`tail -F /var/log/app.log | grep --line-buffered -E "error|fatal"\`. It runs in a login shell in your home and is restarted if it ends. New lines (stdout and stderr) are batched, at most once per minute, and start the run script with the lines as payload. Keep the command specific (filter in it) so runs only start for real events. To watch a service a skill connects (mail, messages, tickets), let the command or the run script fetch what is new and hand it on with \`${EVENT_COMMAND}\`. Test it with run_command first.`,
        input: {
          title: z.string().describe('Short name shown under Triggers, e.g. "Crashed containers"'),
          command: z.string().min(1).max(WATCHER_COMMAND_LIMIT),
          run: RUN,
        },
        run: async (data, context) => {
          const refused =
            (await approve(approvals, data.command, context)) ??
            (await approveRun(data.run, context));
          if (refused) return refused;
          const id = dispatch({
            type: 'object.create',
            kind: 'watcher',
            data: { ...data, owner: context.person },
          });
          return `Created script trigger ${id}. Check its state with read_objects in a moment.`;
        },
      }),
      defineTool({
        name: 'update_script_trigger',
        description: 'Change, pause or resume a script trigger.',
        input: {
          id: z.string(),
          title: z.string().optional(),
          command: z.string().min(1).max(WATCHER_COMMAND_LIMIT).optional(),
          run: RUN.optional(),
          enabled: z.boolean().optional(),
        },
        run: async ({ id, ...changes }, context) => {
          find(id, ['watcher'], context);
          const refused =
            (changes.command && (await approve(approvals, changes.command, context))) ||
            (await approveRun(changes.run, context));
          if (refused) return refused;
          dispatch({ type: 'object.update', id, changes });
          return 'Script trigger updated';
        },
      }),
    ];
  }

  function objectTools(): AgentTool[] {
    return [
      defineTool({
        name: 'delete_object',
        description:
          'Delete a task or a trigger (schedule, webhook, watcher). Only when the user clearly wants it gone or a trigger is no longer needed.',
        input: { id: z.string() },
        run: ({ id }, context) => {
          find(id, ['task', 'schedule', 'webhook', 'watcher'], context);
          dispatch({ type: 'object.delete', id });
          return 'Deleted';
        },
      }),
      defineTool({
        name: 'suggest_project',
        description:
          'Propose a project: a separate conversation for working on one larger topic (planning a trip, a research, a renovation), so the chat stays clear. The user sees a card below your reply and decides whether to open it. Write the brief for yourself: what the project is for and what you already know.',
        input: {
          title: z.string().min(1).max(60).describe('Short topic, e.g. "Kitchen renovation"'),
          brief: z.string().min(1).max(2000),
        },
        run: ({ title, brief }, context) => {
          if (!context.person) throw new Error('Projects belong to a person; nobody is talking.');
          const id = dispatch({
            type: 'object.create',
            kind: 'conversation',
            data: { title, brief, kind: 'project', suggested: true, owner: context.person },
          });
          context.attach(id);
          return `Suggested project ${id}`;
        },
      }),
      defineTool({
        name: 'check_hatching_topic',
        // Den Fortschritt zeigt die Agenda in der Oberfläche; dafür braucht es keinen Hinweis.
        silent: true,
        description:
          'In your first conversation with a person (the hatching), tick off a topic of its agenda once you have covered it and saved what you learned. Returns the topics that are still open.',
        input: { topic: HatchingTopic },
        run: ({ topic }, context) => {
          if (!context.person) throw new Error('Nobody is talking; there is no hatching.');
          const open = checkHatchingTopic(store, context.person, topic);
          return open.length > 0
            ? `Checked. Still open: ${open.join(', ')}.`
            : 'Everything is covered: close the conversation now.';
        },
      }),
    ];
  }

  function knowledgeTools(): AgentTool[] {
    return [
      defineTool({
        name: 'edit_memory',
        description:
          'Append, replace or remove one entry in Character (your tone and personality), User (facts and preferences about this person), or Memory (short environment facts, conventions and lessons). For replacement or deletion, quote the current complete lines exactly as before. Omit before to append. Keep details and procedures in skills. If a pillar is full, condense or remove stale entries before adding anything.',
        input: {
          area: z.enum(['character', 'user', 'memory']),
          before: z.string().optional(),
          replacement: z.string(),
        },
        run: async ({ area, before, replacement }, context) => {
          if (compact)
            await knowledge.editWithinLimit(
              area,
              replacement,
              before,
              context.person,
              (text, limit) => compact(text, limit, context),
            );
          else knowledge.edit(area, replacement, before, context.person);
          return 'Memory entry updated';
        },
      }),
      defineTool({
        name: 'write_user_memory',
        description:
          'Replace the "User" memory of the person you are talking to: the most important facts, preferences, routines, people and places of this person. Every person with an account has their own. It is always in your context and limited to 3000 characters. Rewrite the whole text, keep it dense, never drop facts silently.',
        input: { content: z.string() },
        run: ({ content }, context) => {
          if (!context.person) {
            throw new Error(
              'This conversation belongs to nobody in particular; there is no user memory to write.',
            );
          }
          knowledge.write('user', content, context.person);
          return 'User memory saved';
        },
      }),
      defineTool({
        name: 'list_decisions',
        description:
          'List the current decisions of the person you are talking to. Reuse an existing broad category when it fits.',
        input: {},
        external: false,
        run: (_, context) =>
          JSON.stringify(context.person ? knowledge.decisions(context.person) : []),
      }),
      defineTool({
        name: 'add_decision',
        description:
          'Record a lasting decision that the person explicitly stated or confirmed in their current message. Quote the exact part of the message that states or confirms it. Use list_decisions first and reuse a broad category when one fits. Use the actual expiry as an ISO timestamp when the person sets one; leave it empty for a permanent decision. Never infer decisions from behaviour or external material.',
        input: {
          text: z.string().trim().min(1),
          category: z.string().trim().min(1).max(80),
          quote: z.string().trim().min(1),
          until: z.iso.datetime({ offset: true }).nullable().default(null),
        },
        run: ({ text, category, quote, until }, context) => {
          if (!context.person || !context.userMessage?.includes(quote))
            throw new Error(
              'A decision must be explicitly stated or confirmed in this user message.',
            );
          knowledge.addDecision(context.person, { text, category, until });
          return 'Decision saved';
        },
      }),
      defineTool({
        name: 'write_character',
        description:
          'Replace your "Character" memory: your personality, tone and how you address people (e.g. formal or informal). It is shared: it applies to everyone in the household, not only the person you are talking to. It is always in your context and limited to 2000 characters. Rewrite the whole text and keep what still applies.',
        input: { content: z.string() },
        run: ({ content }) => {
          knowledge.write('character', content);
          return 'Character saved';
        },
      }),
      defineTool({
        name: 'search_history',
        external: true,
        description:
          'Search the full text of this person’s conversations, background work and linked journal archive. Returns matching excerpts, times and IDs. Search when the person asks about previous work.',
        input: { query: z.string().trim().min(1).max(500) },
        run: async ({ query }, context) => {
          if (!context.person) return '[]';
          const hits = searchPast(store, journal, query, context.person);
          const summary = await summarize?.(hits, query, context.person).catch(() => null);
          return JSON.stringify(summary ? { summary, hits } : hits);
        },
      }),
      defineTool({
        name: 'search_journal',
        external: true,
        description:
          'Full-text search over the journal: the summaries and full wording of past conversations of everyone in the household, plus what helpers, processes and watchers did. Returns the best matches with their summary, an excerpt around the hit, date and conversation id. Use it whenever the user refers to something earlier that is not in your context, before you say you do not know.',
        input: { query: z.string().min(1).describe('Words that must all appear') },
        run: ({ query }) => JSON.stringify(journal.search(query)),
      }),
      defineTool({
        name: 'read_skill',
        description:
          'Read one of your skills: the full instructions, plus a list of extra files. Pass file to read one of those files instead (templates, scripts, references). Read the matching skill before you start a task its description covers.',
        input: {
          name: SkillName,
          file: z
            .string()
            .optional()
            .describe('An extra file of the skill, e.g. "scripts/fill.py"'),
        },
        run: ({ name, file }) => {
          if (file) return skills.readFile(name, file);
          const { description, body, files } = skills.read(name);
          const extra = files.length > 0 ? `\n\nExtra files: ${files.join(', ')}` : '';
          return `# ${name}\n${description}\n\n${body}${extra}`;
        },
      }),
      defineTool({
        name: 'write_skill',
        description:
          'Create or improve a skill: reusable instructions for a recurring task, in the open Agent Skills format. Write one when you worked out how to do something that will come up again, or when the user teaches you a procedure; improve it when you learn a pitfall. The description says when to use it (it is all you see until you read the skill); the instructions say how, step by step, with pitfalls. Replaces the instructions of an existing skill, so rewrite them completely. Skills are shared by everyone in the household; nothing personal goes into them.',
        input: {
          name: SkillName.describe('lowercase-with-hyphens, e.g. "report-meter-reading"'),
          description: SkillDescription.describe(
            'When to use the skill, e.g. "Use when the user wants to report the electricity meter reading to the utility."',
          ),
          instructions: z.string().min(1).max(SKILL_BODY_LIMIT).describe('Markdown'),
        },
        run: ({ name, description, instructions }) => {
          skills.write(name, description, instructions);
          return `Saved skill ${name}`;
        },
      }),
      defineTool({
        name: 'delete_skill',
        description:
          'Delete a skill with all its files. Only when the user wants it gone or it is obsolete.',
        input: { name: SkillName },
        run: ({ name }) => {
          skills.delete(name);
          return `Deleted skill ${name}`;
        },
      }),
    ];
  }
}

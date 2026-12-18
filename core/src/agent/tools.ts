import {
  Gesture,
  HatchingTopic,
  MAX_CHOICES,
  Repeat,
  SKILL_BODY_LIMIT,
  SkillDescription,
  SkillName,
  TaskMode,
  TRIGGER_DELAY_LIMIT,
  TRIGGER_SCRIPT_LIMIT,
  WATCHER_COMMAND_LIMIT,
  WATCHER_PATTERN_LIMIT,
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

/** Wer an einer Aufgabe arbeitet; die Person sieht es als kleines Symbol im Plan. */
const TASK_MODE = TaskMode.optional().describe(
  'Who works on it: "together" (you and the person in the chat, the default), "background" (a helper or process of yours is on it) or "waiting" (it waits for the person, e.g. to finish a sign-in). Keep it current.',
);

/** Die Bausteine, die jeder Auslöser zwischen Ereignis und Agent schalten kann. */
const TRIGGER_STEPS = {
  script: z
    .string()
    .max(TRIGGER_SCRIPT_LIMIT)
    .nullable()
    .optional()
    .describe(
      'Optional filter: a bash script run in your home whenever the trigger fires. It gets the event content (webhook body, matching lines) in $JARVOS_PAYLOAD. Empty output ends the run without waking you; otherwise its output becomes the content you receive. Test it with run_command first. null removes it.',
    ),
  delay_minutes: z
    .number()
    .int()
    .min(0)
    .max(TRIGGER_DELAY_LIMIT)
    .optional()
    .describe('Minutes to wait after the trigger (and its script) before you are woken'),
};

/** Alles, worauf die Werkzeuge zugreifen. */
export interface ToolContext {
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
  /**
   * Übersetzt die Bausteine eines Auslösers in Objektfelder. Ein neues Filter-Skript braucht
   * vorher die Freigabe; `refused` ist dann die Erklärung für das Modell.
   */
  const triggerSteps = async (
    {
      script,
      delay_minutes: delayMinutes,
    }: { script?: string | null | undefined; delay_minutes?: number | undefined },
    context: RunContext,
  ): Promise<{
    refused: string | null;
    steps: { script?: string | null; delayMinutes?: number };
  }> => {
    const trimmed = script === undefined ? undefined : script?.trim() || null;
    const refused = trimmed ? await approve(approvals, trimmed, context) : null;
    return {
      refused,
      steps: {
        ...(trimmed !== undefined && { script: trimmed }),
        ...(delayMinutes !== undefined && { delayMinutes }),
      },
    };
  };

  return [
    defineTool({
      name: 'read_objects',
      description:
        'List Jarv-OS objects (tasks, schedules, webhooks and watchers) with their ids. Call this before changing existing objects.',
      input: {
        kind: z
          .enum(['task', 'schedule', 'webhook', 'watcher'])
          .optional()
          .describe('Only objects of this kind'),
      },
      run: ({ kind }, context) => {
        const readable = new Set(kind ? [kind] : ['task', 'schedule', 'webhook', 'watcher']);
        const objects = Object.values(store.objects)
          .filter((o) => readable.has(o.kind) && visible(o, context))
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
    defineTool({
      name: 'create_task',
      description:
        'Create a task in the Jarv-OS task list. Open tasks come back to you with the heartbeat until they are done.',
      input: {
        title: z.string().describe('Short, actionable title'),
        notes: z.string().optional().describe('Details, links or steps'),
        mode: TASK_MODE,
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
      description:
        'Change a task: rename it, mark it done or undone, change its notes or who works on it.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        done: z.boolean().optional(),
        notes: z.string().optional(),
        mode: TASK_MODE,
      },
      run: ({ id, ...changes }, context) => {
        find(id, ['task'], context);
        dispatch({ type: 'object.update', id, changes });
        context.attach(id);
        return 'Task updated';
      },
    }),
    defineTool({
      name: 'create_schedule',
      description:
        'Schedule yourself: at the given time the instruction arrives as an event in your chat and you act on it with the context at hand. Use it for reminders, briefings, recurring checks and every follow-up you promise. Times are in the user\'s time zone; "once" takes an ISO date-time with offset. With a script, the schedule only wakes you when the script prints something (a price, a status page, new files), so you are only woken when there is news.',
      input: {
        title: z.string().describe('Short name shown under Triggers, e.g. "Morning briefing"'),
        instruction: z.string().describe('What you should do when it runs, written for yourself'),
        repeat: Repeat.describe(
          '{type:"once",at} | {type:"daily",time:"HH:MM",days:[0-6, 0=Sunday]} | {type:"interval",minutes}',
        ),
        ...TRIGGER_STEPS,
      },
      run: async ({ script, delay_minutes, ...data }, context) => {
        const { refused, steps } = await triggerSteps({ script, delay_minutes }, context);
        if (refused) return refused;
        const id = dispatch({
          type: 'object.create',
          kind: 'schedule',
          data: { ...data, ...steps, owner: context.person },
        });
        return `Created schedule ${id}`;
      },
    }),
    defineTool({
      name: 'update_schedule',
      description: 'Change, pause or resume a schedule.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        instruction: z.string().optional(),
        repeat: Repeat.optional(),
        ...TRIGGER_STEPS,
        enabled: z.boolean().optional(),
      },
      run: async ({ id, script, delay_minutes, ...changes }, context) => {
        find(id, ['schedule'], context);
        const { refused, steps } = await triggerSteps({ script, delay_minutes }, context);
        if (refused) return refused;
        dispatch({ type: 'object.update', id, changes: { ...changes, ...steps } });
        return 'Schedule updated';
      },
    }),
    defineTool({
      name: 'create_webhook',
      description:
        'Get woken up when something happens in another system that can call a URL, e.g. a Home Assistant automation ("night mode ended", "washing machine done"), a CI pipeline or a form. The other system sends a POST with an optional body; the body arrives with the instruction as an event in your chat. Prefer this over polling whenever the other side can push. Combine it with a delay, e.g. "night mode ended → wait 20 minutes → morning briefing".',
      input: {
        title: z.string().describe('Short name shown under Triggers, e.g. "Night mode ended"'),
        instruction: z
          .string()
          .describe('What you should do when it is called, written for yourself'),
        ...TRIGGER_STEPS,
      },
      run: async ({ script, delay_minutes, ...data }, context) => {
        const { refused, steps } = await triggerSteps({ script, delay_minutes }, context);
        if (refused) return refused;
        const id = dispatch({
          type: 'object.create',
          kind: 'webhook',
          data: { ...data, ...steps, owner: context.person },
        });
        const webhook = find(id, ['webhook'], context) as JarvObject<'webhook'>;
        return `Created webhook ${id}. The other system calls POST /hooks/${id}?key=${webhook.data.key} on the Jarv-OS address. The user can copy the full URL under Triggers; tell them where to put it.`;
      },
    }),
    defineTool({
      name: 'update_webhook',
      description: 'Change, pause or resume a webhook.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        instruction: z.string().optional(),
        ...TRIGGER_STEPS,
        enabled: z.boolean().optional(),
      },
      run: async ({ id, script, delay_minutes, ...changes }, context) => {
        find(id, ['webhook'], context);
        const { refused, steps } = await triggerSteps({ script, delay_minutes }, context);
        if (refused) return refused;
        dispatch({ type: 'object.update', id, changes: { ...changes, ...steps } });
        return 'Webhook updated';
      },
    }),
    defineTool({
      name: 'create_watcher',
      description:
        'Watch a long-running command in your workspace and get woken up when its output matches a filter, e.g. `docker events --filter event=die` or `tail -F /var/log/app.log` with the filter `error|fatal`. The command runs in a login shell in your home and is restarted if it ends; stdout and stderr go through `grep -E` with the pattern. Matching lines arrive as an event in your chat (batched, at most once per minute) together with the instruction. Test the command with run_command first, and keep the pattern specific so you are not woken up for noise.',
      input: {
        title: z.string().describe('Short name shown under Triggers, e.g. "Crashed containers"'),
        instruction: z
          .string()
          .describe('What you should do with the matching lines, written for yourself'),
        command: z.string().min(1).max(WATCHER_COMMAND_LIMIT),
        pattern: z
          .string()
          .min(1)
          .max(WATCHER_PATTERN_LIMIT)
          .describe('Extended regular expression as for grep -E'),
        ignore_case: z.boolean().optional(),
        ...TRIGGER_STEPS,
      },
      run: async ({ ignore_case: ignoreCase = false, script, delay_minutes, ...data }, context) => {
        const refused = await approve(approvals, data.command, context);
        if (refused) return refused;
        const { refused: scriptRefused, steps } = await triggerSteps(
          { script, delay_minutes },
          context,
        );
        if (scriptRefused) return scriptRefused;
        const id = dispatch({
          type: 'object.create',
          kind: 'watcher',
          data: { ...data, ...steps, ignoreCase, owner: context.person },
        });
        return `Created watcher ${id}. Check its state with read_objects in a moment.`;
      },
    }),
    defineTool({
      name: 'update_watcher',
      description: 'Change, pause or resume a watcher.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        instruction: z.string().optional(),
        command: z.string().min(1).max(WATCHER_COMMAND_LIMIT).optional(),
        pattern: z.string().min(1).max(WATCHER_PATTERN_LIMIT).optional(),
        ignore_case: z.boolean().optional(),
        ...TRIGGER_STEPS,
        enabled: z.boolean().optional(),
      },
      run: async ({ id, ignore_case: ignoreCase, script, delay_minutes, ...changes }, context) => {
        find(id, ['watcher'], context);
        const refused = changes.command && (await approve(approvals, changes.command, context));
        if (refused) return refused;
        const { refused: scriptRefused, steps } = await triggerSteps(
          { script, delay_minutes },
          context,
        );
        if (scriptRefused) return scriptRefused;
        dispatch({
          type: 'object.update',
          id,
          changes: {
            ...changes,
            ...steps,
            ...(ignoreCase !== undefined && { ignoreCase }),
          },
        });
        return 'Watcher updated';
      },
    }),
    defineTool({
      name: 'delete_object',
      description:
        'Delete a task, a schedule, a webhook or a watcher. Only when the user clearly wants it gone or a trigger is no longer needed.',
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
      name: 'search_journal',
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
        file: z.string().optional().describe('An extra file of the skill, e.g. "scripts/fill.py"'),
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

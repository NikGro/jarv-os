import {
  Gesture,
  MAX_CHOICES,
  Repeat,
  WATCHER_COMMAND_LIMIT,
  WATCHER_PATTERN_LIMIT,
  type JarvObject,
  type ObjectKind,
} from '@jarvos/schema';
import { z } from 'zod';
import type { Journal } from '../journal.js';
import type { Knowledge } from '../knowledge.js';
import type { Notebook } from '../notebook.js';
import type { Store } from '../store.js';
import { isVisible } from '../visibility.js';
import { defineTool, type AgentTool, type RunContext } from './provider.js';

/** Alles, worauf die Werkzeuge zugreifen. */
export interface ToolContext {
  store: Store;
  knowledge: Knowledge;
  journal: Journal;
  notebook: Notebook;
}

/**
 * Die nativen Jarv-OS-Werkzeuge. Sie verändern Objekte nur über Aktionen,
 * damit jede Änderung im Event-Log steht und sofort auf allen Geräten erscheint.
 * Beschreibungen sind englisch, weil sie sich an das Modell richten.
 */
export function createTools({ store, knowledge, journal, notebook }: ToolContext): AgentTool[] {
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

  return [
    defineTool({
      name: 'read_objects',
      description:
        'List Jarv-OS objects (tasks, schedules and watchers) with their ids. Call this before changing existing objects.',
      input: {
        kind: z
          .enum(['task', 'schedule', 'watcher'])
          .optional()
          .describe('Only objects of this kind'),
      },
      run: ({ kind }, context) => {
        const readable = new Set(kind ? [kind] : ['task', 'schedule', 'watcher']);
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
        'Create a task in the Jarv-OS task list. Use assignee "agent" for work you take on yourself.',
      input: {
        title: z.string().describe('Short, actionable title'),
        due: z.string().optional().describe('Due date as YYYY-MM-DD'),
        assignee: z.enum(['user', 'agent']).optional(),
        notes: z.string().optional().describe('Details, links or steps'),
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
        'Change a task: rename it, mark it done or undone, change its due date, assignee or notes.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        done: z.boolean().optional(),
        due: z.string().nullable().optional().describe('YYYY-MM-DD or null to remove'),
        assignee: z.enum(['user', 'agent']).optional(),
        notes: z.string().optional(),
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
        'Schedule yourself: at the given time the instruction arrives as an event in the main conversation and you act on it with the context at hand. Use it for reminders, briefings, recurring checks and every follow-up you promise. Times are in the user\'s time zone; "once" takes an ISO date-time with offset.',
      input: {
        title: z.string().describe('Short name shown under Triggers, e.g. "Morning briefing"'),
        instruction: z.string().describe('What you should do when it runs, written for yourself'),
        repeat: Repeat.describe(
          '{type:"once",at} | {type:"daily",time:"HH:MM",days:[0-6, 0=Sunday]} | {type:"interval",minutes}',
        ),
      },
      run: (data, context) => {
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
      description: 'Change, pause or resume a schedule.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        instruction: z.string().optional(),
        repeat: Repeat.optional(),
        enabled: z.boolean().optional(),
      },
      run: ({ id, ...changes }, context) => {
        find(id, ['schedule'], context);
        dispatch({ type: 'object.update', id, changes });
        return 'Schedule updated';
      },
    }),
    defineTool({
      name: 'create_watcher',
      description:
        'Watch a long-running command in your workspace and get woken up when its output matches a filter, e.g. `docker events --filter event=die` or `tail -F /var/log/app.log` with the filter `error|fatal`. The command runs in a login shell in your home and is restarted if it ends; stdout and stderr go through `grep -E` with the pattern. Matching lines arrive as an event in the main conversation (batched, at most once per minute) together with the instruction. Test the command with run_command first, and keep the pattern specific so you are not woken up for noise.',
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
      },
      run: ({ ignore_case: ignoreCase = false, ...data }, context) => {
        const id = dispatch({
          type: 'object.create',
          kind: 'watcher',
          data: { ...data, ignoreCase, owner: context.person },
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
        enabled: z.boolean().optional(),
      },
      run: ({ id, ignore_case: ignoreCase, ...changes }, context) => {
        find(id, ['watcher'], context);
        dispatch({
          type: 'object.update',
          id,
          changes: ignoreCase === undefined ? changes : { ...changes, ignoreCase },
        });
        return 'Watcher updated';
      },
    }),
    defineTool({
      name: 'delete_object',
      description:
        'Delete a task, a schedule or a watcher. Only when the user clearly wants it gone or a schedule or watcher is no longer needed.',
      input: { id: z.string() },
      run: ({ id }, context) => {
        find(id, ['task', 'schedule', 'watcher'], context);
        dispatch({ type: 'object.delete', id });
        return 'Deleted';
      },
    }),
    defineTool({
      name: 'suggest_subchat',
      description:
        'Propose a subchat: a separate conversation for one larger topic (a project, a research, planning a trip), so the main conversation stays clear. The user sees a card below your reply and decides whether to open it. Write the brief for yourself: what the subchat is for and what you already know.',
      input: {
        title: z.string().min(1).max(60).describe('Short topic, e.g. "Kitchen renovation"'),
        brief: z.string().min(1).max(2000),
      },
      run: ({ title, brief }, context) => {
        if (!context.person) throw new Error('Subchats belong to a person; nobody is talking.');
        const id = dispatch({
          type: 'object.create',
          kind: 'conversation',
          data: { title, brief, kind: 'sub', suggested: true, owner: context.person },
        });
        context.attach(id);
        return `Suggested subchat ${id}`;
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
        'Full-text search in the journal, the chronicle of past conversations across all channels. Use it when the user refers to something earlier that is not in your context.',
      input: { query: z.string().min(1).describe('Words that must all appear') },
      run: ({ query }, context) => JSON.stringify(journal.search(context.person, query)),
    }),
    defineTool({
      name: 'notebook_list',
      description:
        'List folders and Markdown files in your notebook, the free-form store for everything that is not about you or the user: research, projects, how things work at home.',
      input: {
        path: z.string().optional().describe('Folder relative to the notebook root'),
        recursive: z.boolean().optional(),
      },
      run: ({ path, recursive }) => JSON.stringify(notebook.list(path, recursive)),
    }),
    defineTool({
      name: 'notebook_read',
      description: 'Read a Markdown file from your notebook.',
      input: { path: z.string().describe('For example "projects/move/index.md"') },
      run: ({ path }) => notebook.read(path),
    }),
    defineTool({
      name: 'notebook_write',
      description:
        'Create or overwrite a Markdown file in your notebook; missing folders are created. Keep an index.md in every main folder up to date.',
      input: { path: z.string().describe('Ends with .md'), content: z.string() },
      run: ({ path, content }) => {
        notebook.write(path, content);
        return `Saved ${path}`;
      },
    }),
    defineTool({
      name: 'notebook_delete',
      description: 'Delete a file or a whole folder from your notebook.',
      input: { path: z.string() },
      run: ({ path }) => {
        notebook.delete(path);
        return `Deleted ${path}`;
      },
    }),
    defineTool({
      name: 'notebook_search',
      description: 'Search all notebook files for a word or phrase (case-insensitive).',
      input: { query: z.string().min(1) },
      run: ({ query }) => JSON.stringify(notebook.search(query)),
    }),
  ];
}

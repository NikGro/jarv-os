import { Gesture, MAX_CHOICES, Repeat } from '@jarvos/schema';
import { z } from 'zod';
import type { Journal } from '../journal.js';
import type { Knowledge } from '../knowledge.js';
import type { Notebook } from '../notebook.js';
import type { Store } from '../store.js';
import { defineTool, type AgentTool } from './provider.js';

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

  return [
    defineTool({
      name: 'read_objects',
      description:
        'List Jarv-OS objects (tasks, lists and schedules) with their ids. Call this before changing existing objects.',
      input: {
        kind: z.enum(['task', 'list', 'schedule']).optional().describe('Only objects of this kind'),
      },
      run: ({ kind }) => {
        const readable = new Set(kind ? [kind] : ['task', 'list', 'schedule']);
        const objects = Object.values(store.objects)
          .filter((o) => readable.has(o.kind))
          .map(({ id, kind: k, data }) => ({ id, kind: k, data }));
        return JSON.stringify(objects);
      },
    }),
    defineTool({
      name: 'show_objects',
      description:
        'Show tasks or lists as live, interactive cards below your reply, e.g. when the user asks to see their shopping list. Objects you create or change are shown automatically.',
      input: { ids: z.array(z.string()).min(1).max(10) },
      run: ({ ids }, context) => {
        for (const id of ids) {
          if (!store.get(id)) throw new Error(`Object not found: ${id}`);
          context.attach(id);
        }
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
        const id = dispatch({ type: 'object.create', kind: 'task', data });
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
        dispatch({ type: 'object.update', id, changes });
        context.attach(id);
        return 'Task updated';
      },
    }),
    defineTool({
      name: 'create_list',
      description: 'Create a list such as a shopping list, optionally with initial items.',
      input: { title: z.string(), items: z.array(z.string()).optional() },
      run: ({ title, items = [] }, context) => {
        const listId = dispatch({ type: 'object.create', kind: 'list', data: { title } });
        for (const text of items) dispatch({ type: 'list.item.add', listId, text });
        context.attach(listId);
        return `Created list ${listId}`;
      },
    }),
    defineTool({
      name: 'rename_list',
      description: 'Rename a list.',
      input: { listId: z.string(), title: z.string() },
      run: ({ listId, title }, context) => {
        dispatch({ type: 'object.update', id: listId, changes: { title } });
        context.attach(listId);
        return 'List renamed';
      },
    }),
    defineTool({
      name: 'add_list_items',
      description: 'Add items to an existing list.',
      input: { listId: z.string(), items: z.array(z.string()).min(1) },
      run: ({ listId, items }, context) => {
        for (const text of items) dispatch({ type: 'list.item.add', listId, text });
        context.attach(listId);
        return `Added ${String(items.length)} item(s)`;
      },
    }),
    defineTool({
      name: 'update_list_item',
      description: 'Check off, uncheck or rename a list item.',
      input: {
        listId: z.string(),
        itemId: z.string(),
        done: z.boolean().optional(),
        text: z.string().optional(),
      },
      run: ({ listId, itemId, ...changes }, context) => {
        dispatch({ type: 'list.item.update', listId, itemId, changes });
        context.attach(listId);
        return 'Item updated';
      },
    }),
    defineTool({
      name: 'remove_list_items',
      description: 'Remove items from a list, or all checked-off items at once.',
      input: {
        listId: z.string(),
        itemIds: z.array(z.string()).optional(),
        checkedOff: z.boolean().optional().describe('true removes all checked-off items'),
      },
      run: ({ listId, itemIds = [], checkedOff }, context) => {
        if (checkedOff) dispatch({ type: 'list.item.removeDone', listId });
        for (const itemId of itemIds) dispatch({ type: 'list.item.remove', listId, itemId });
        context.attach(listId);
        return 'Items removed';
      },
    }),
    defineTool({
      name: 'create_schedule',
      description:
        'Schedule yourself: at the given time the instruction arrives as an event in the main conversation and you act on it with the context at hand. Use it for reminders, briefings, recurring checks and every follow-up you promise. Times are in the user\'s time zone; "once" takes an ISO date-time with offset.',
      input: {
        title: z.string().describe('Short name shown in Automations, e.g. "Morning briefing"'),
        instruction: z.string().describe('What you should do when it runs, written for yourself'),
        repeat: Repeat.describe(
          '{type:"once",at} | {type:"daily",time:"HH:MM",days:[0-6, 0=Sunday]} | {type:"interval",minutes}',
        ),
      },
      run: (data) => {
        const id = dispatch({ type: 'object.create', kind: 'schedule', data });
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
      run: ({ id, ...changes }) => {
        if (store.get(id)?.kind !== 'schedule') throw new Error(`No schedule with id ${id}`);
        dispatch({ type: 'object.update', id, changes });
        return 'Schedule updated';
      },
    }),
    defineTool({
      name: 'delete_object',
      description:
        'Delete a task, a whole list or a schedule. Only when the user clearly wants it gone or a schedule is no longer needed.',
      input: { id: z.string() },
      run: ({ id }) => {
        const kind = store.get(id)?.kind;
        if (kind !== 'task' && kind !== 'list' && kind !== 'schedule') {
          throw new Error(`No task, list or schedule with id ${id}`);
        }
        dispatch({ type: 'object.delete', id });
        return 'Deleted';
      },
    }),
    defineTool({
      name: 'write_user_memory',
      description:
        'Replace the "User" memory: the most important facts, preferences, routines, people and places of the user. It is always in your context and limited to 3000 characters. Rewrite the whole text, keep it dense, never drop facts silently.',
      input: { content: z.string() },
      run: ({ content }) => {
        knowledge.write('user', content);
        return 'User memory saved';
      },
    }),
    defineTool({
      name: 'search_journal',
      description:
        'Full-text search in the journal, the chronicle of past conversations across all channels. Use it when the user refers to something earlier that is not in your context.',
      input: { query: z.string().min(1).describe('Words that must all appear') },
      run: ({ query }) => JSON.stringify(journal.search(query)),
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

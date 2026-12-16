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
        'List Jarv-OS objects (tasks and lists) with their ids. Call this before changing existing objects.',
      input: { kind: z.enum(['task', 'list']).optional().describe('Only objects of this kind') },
      run: ({ kind }) => {
        const objects = Object.values(store.objects)
          .filter((o) => (kind ? o.kind === kind : o.kind === 'task' || o.kind === 'list'))
          .map(({ id, kind: k, data }) => ({ id, kind: k, data }));
        return JSON.stringify(objects);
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
      },
      run: (data) => `Created task ${dispatch({ type: 'object.create', kind: 'task', data })}`,
    }),
    defineTool({
      name: 'update_task',
      description: 'Change a task: rename it, mark it done or undone, or change its due date.',
      input: {
        id: z.string(),
        title: z.string().optional(),
        done: z.boolean().optional(),
        due: z.string().nullable().optional().describe('YYYY-MM-DD or null to remove'),
      },
      run: ({ id, ...changes }) => {
        dispatch({ type: 'object.update', id, changes });
        return 'Task updated';
      },
    }),
    defineTool({
      name: 'create_list',
      description: 'Create a list such as a shopping list, optionally with initial items.',
      input: { title: z.string(), items: z.array(z.string()).optional() },
      run: ({ title, items = [] }) => {
        const listId = dispatch({ type: 'object.create', kind: 'list', data: { title } });
        for (const text of items) dispatch({ type: 'list.item.add', listId, text });
        return `Created list ${listId}`;
      },
    }),
    defineTool({
      name: 'add_list_items',
      description: 'Add items to an existing list.',
      input: { listId: z.string(), items: z.array(z.string()).min(1) },
      run: ({ listId, items }) => {
        for (const text of items) dispatch({ type: 'list.item.add', listId, text });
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
      run: ({ listId, itemId, ...changes }) => {
        dispatch({ type: 'list.item.update', listId, itemId, changes });
        return 'Item updated';
      },
    }),
    defineTool({
      name: 'remove_list_item',
      description: 'Remove an item from a list.',
      input: { listId: z.string(), itemId: z.string() },
      run: ({ listId, itemId }) => {
        dispatch({ type: 'list.item.remove', listId, itemId });
        return 'Item removed';
      },
    }),
    defineTool({
      name: 'delete_object',
      description: 'Delete a task or a whole list. Only when the user clearly wants it gone.',
      input: { id: z.string() },
      run: ({ id }) => {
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

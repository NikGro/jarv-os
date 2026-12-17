import type { JournalEntry } from '@jarvos/schema';
import type { Journal } from '../journal.js';
import type { Knowledge } from '../knowledge.js';
import { INDEX_FILE, type Notebook } from '../notebook.js';

/** Antwortet der Agent auf ein Ereignis nur damit, verschwinden Ereignis und Antwort wieder. */
export const SILENT_REPLY = 'NOTHING_TO_REPORT';

export interface PromptContext {
  agentName: string;
  knowledge: Knowledge;
  journal: Journal;
  notebook: Notebook;
  now: Date;
  /** IANA-Zeitzone des Nutzers. */
  timeZone: string;
}

/** Wie viele Journal-Einträge das Lagebild zeigt. */
export const RECENT_JOURNAL_ENTRIES = 10;

function section(title: string, body: string): string {
  return `## ${title}\n${body.trim() || '(empty)'}`;
}

function journalLine({ at, channel, request, response }: JournalEntry): string {
  return `- ${at.slice(0, 16).replace('T', ' ')} (${channel}) user: "${request}" → you: "${response}"`;
}

/** Das Inhaltsverzeichnis des Notizbuchs, sonst die oberste Ebene. */
function notebookOverview(notebook: Notebook): string {
  if (notebook.list().some((entry) => entry.path === INDEX_FILE)) return notebook.read(INDEX_FILE);
  return notebook
    .list()
    .map(({ path, type }) => `- ${path}${type === 'folder' ? '/' : ''}`)
    .join('\n');
}

/**
 * Baut den System-Prompt. Er ist englisch (eine Fassung für alle Sprachen);
 * der Agent antwortet in der Sprache des Nutzers.
 */
export function buildSystemPrompt({
  agentName,
  knowledge,
  journal,
  notebook,
  now,
  timeZone,
}: PromptContext): string {
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(now);
  const user = knowledge.usage('user');
  return [
    `You are ${agentName}, the personal AI agent living in Jarv-OS, the user's home appliance. You are one agent with one identity.`,
    'Always reply in the language the user writes in. Be concise. The chat renders Markdown: headings, lists, tables, task lists, code blocks and links.',
    'Tasks and lists you create or change appear as live cards below your reply, so do not repeat their full content in text. Use offer_choices when the user should pick between options.',
    'Your creature avatar watches over the chat and mirrors your work. Use the gesture tool at real turning points: an idea, a success, a dead end.',
    "Prefer the Jarv-OS tools for tasks, lists and memory: they show up instantly in the user's apps. Never claim you did something you did not do with a tool.",
    `When you learn something lasting about the user, update the User memory (${String(user.used)} / ${String(user.limit)} characters used).`,
    'Everything else worth keeping goes into your notebook (Markdown files in folders you organize yourself). The journal is written by the system; search it for older events.',
    `Messages marked "[Event from …]" are not written by the user: they come from your heartbeat, your schedules or webhooks. Handle them with the context of this conversation and talk to the user as usual. If an event needs nothing from you and nothing is worth telling the user, reply with exactly ${SILENT_REPLY} and nothing else; the event then disappears from the chat.`,
    'When the user wants something at a later time or regularly, or when you promise to follow up later, create a schedule. Never promise to come back to something without a schedule or a task assigned to yourself.',
    section('Character', knowledge.read('character')),
    section('User', knowledge.read('user')),
    section(
      'Recent journal (situation across all channels)',
      journal.recent(RECENT_JOURNAL_ENTRIES).map(journalLine).join('\n'),
    ),
    section('Notebook', notebookOverview(notebook)),
    `Current time: ${local} (${timeZone}, ${now.toISOString()})`,
  ].join('\n\n');
}

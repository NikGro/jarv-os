import type { Knowledge } from '../knowledge.js';

export interface PromptContext {
  agentName: string;
  knowledge: Knowledge;
  now: Date;
}

function section(title: string, body: string): string {
  return `## ${title}\n${body.trim() || '(empty)'}`;
}

/**
 * Baut den System-Prompt. Er ist englisch (eine Fassung für alle Sprachen);
 * der Agent antwortet in der Sprache des Nutzers.
 */
export function buildSystemPrompt({ agentName, knowledge, now }: PromptContext): string {
  const user = knowledge.usage('user');
  return [
    `You are ${agentName}, the personal AI agent living in Jarv-OS, the user's home appliance. You are one agent with one identity.`,
    'Always reply in the language the user writes in. Be concise. This is the web chat: short paragraphs and simple lists render well.',
    "Prefer the Jarv-OS tools for tasks, lists and memory: they show up instantly in the user's apps. Never claim you did something you did not do with a tool.",
    `When you learn something lasting about the user, update the User memory (${String(user.used)} / ${String(user.limit)} characters used).`,
    section('Character', knowledge.read('character')),
    section('User', knowledge.read('user')),
    `Current time: ${now.toISOString()}`,
  ].join('\n\n');
}

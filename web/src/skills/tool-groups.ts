import type { ToolInfo } from '@jarvos/schema';

/** Gruppen, in denen die Oberfläche die Werkzeuge des Agenten zeigt, in dieser Reihenfolge. */
export const TOOL_GROUPS = [
  'plan',
  'triggers',
  'memory',
  'skills',
  'workspace',
  'web',
  'accounts',
  'vault',
  'chat',
  'collection',
  'other',
] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

const groupOf: Record<string, ToolGroup> = {
  read_objects: 'plan',
  show_objects: 'plan',
  create_task: 'plan',
  update_task: 'plan',
  delete_object: 'plan',
  create_schedule: 'triggers',
  update_schedule: 'triggers',
  create_webhook: 'triggers',
  update_webhook: 'triggers',
  create_script_trigger: 'triggers',
  update_script_trigger: 'triggers',
  write_user_memory: 'memory',
  write_character: 'memory',
  write_rules: 'memory',
  update_profile: 'memory',
  search_journal: 'memory',
  read_skill: 'skills',
  write_skill: 'skills',
  delete_skill: 'skills',
  search_skill_catalog: 'skills',
  run_command: 'workspace',
  list_files: 'workspace',
  read_file: 'workspace',
  write_file: 'workspace',
  start_background_process: 'workspace',
  stop_background_process: 'workspace',
  browser_open: 'web',
  browser_click: 'web',
  browser_type: 'web',
  browser_press: 'web',
  browser_back: 'web',
  browser_read: 'web',
  browser_close: 'web',
  list_calendar_events: 'accounts',
  create_calendar_event: 'accounts',
  search_mail: 'accounts',
  read_mail: 'accounts',
  draft_mail: 'accounts',
  list_reminders: 'accounts',
  add_reminder: 'accounts',
  complete_reminder: 'accounts',
  list_vault: 'vault',
  request_secret: 'vault',
  save_secret: 'vault',
  offer_choices: 'chat',
  gesture: 'chat',
  suggest_project: 'chat',
  check_hatching_topic: 'chat',
};

/**
 * Ordnet Werkzeuge ihren Gruppen zu: eingebaute Werkzeuge von Claude Code
 * (Websuche) zusammen mit dem Browser unter „Web“, die
 * der Sammlung unter „Sammlung“. Leere Gruppen fehlen, Unbekanntes landet unter „Weitere“.
 */
export function groupTools(tools: readonly ToolInfo[]): [ToolGroup, string[]][] {
  const groups = new Map<ToolGroup, string[]>();
  for (const { name, source } of tools) {
    const group =
      source === 'claude'
        ? 'web'
        : source === 'collection'
          ? 'collection'
          : (groupOf[name] ?? 'other');
    groups.set(group, [...(groups.get(group) ?? []), name]);
  }
  return TOOL_GROUPS.flatMap((group) => {
    const tools = groups.get(group);
    return tools ? [[group, tools] as [ToolGroup, string[]]] : [];
  });
}

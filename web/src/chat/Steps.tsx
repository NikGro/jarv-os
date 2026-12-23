import type { MessageKey } from '@jarvos/i18n';
import type { InterimText } from '@jarvos/schema';
import { ChevronRight, LoaderCircle, Wrench } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useI18n } from '@/i18n';
import { Markdown } from '@/markdown';

/** Werkzeuge mit eigener Beschriftung. Reine Anzeige-Werkzeuge erscheinen nicht als Schritt. */
const toolKeys: Record<string, MessageKey | null> = {
  read_objects: 'chat.tool.read_objects',
  show_objects: null,
  offer_choices: null,
  share_file: null,
  gesture: null,
  create_task: 'chat.tool.create_task',
  update_task: 'chat.tool.update_task',
  delete_object: 'chat.tool.delete_object',
  create_schedule: 'chat.tool.schedule',
  update_schedule: 'chat.tool.schedule',
  write_user_memory: 'chat.tool.write_user_memory',
  write_character: 'chat.tool.write_character',
  list_vault: 'chat.tool.vault',
  request_secret: 'chat.tool.vault',
  save_secret: 'chat.tool.vault',
  suggest_project: 'chat.tool.suggest_project',
  create_webhook: 'chat.tool.webhook',
  update_webhook: 'chat.tool.webhook',
  create_script_trigger: 'chat.tool.watcher',
  update_script_trigger: 'chat.tool.watcher',
  read_system: 'chat.tool.read_system',
  change_settings: 'chat.tool.change_settings',
  control_system: 'chat.tool.control_system',
  read_skill: 'chat.tool.read_skill',
  write_skill: 'chat.tool.write_skill',
  delete_skill: 'chat.tool.write_skill',
  run_command: 'chat.tool.run_command',
  install_program: 'chat.tool.install_program',
  ssh: 'chat.tool.ssh',
  start_background_process: 'chat.tool.background',
  stop_background_process: 'chat.tool.run_command',
  Agent: 'chat.tool.subagent',
  list_files: 'chat.tool.workspace_read',
  read_file: 'chat.tool.workspace_read',
  write_file: 'chat.tool.workspace_write',
};

type Step = { kind: 'text'; text: string } | { kind: 'tool'; label: string; count: number };

/** Der Weg zur Antwort in seiner Reihenfolge; gleiche Werkzeuge hintereinander zählen zusammen. */
export function replySteps(
  tools: readonly string[],
  interim: readonly InterimText[],
  t: (key: MessageKey) => string,
): Step[] {
  const steps: Step[] = [];
  const addTexts = (at: number) => {
    for (const { text } of interim.filter((entry) => entry.at === at))
      steps.push({ kind: 'text', text });
  };
  tools.forEach((name, index) => {
    addTexts(index);
    const key = name in toolKeys ? toolKeys[name] : 'chat.tool.other';
    if (!key) return;
    const label = t(key);
    const last = steps.at(-1);
    if (last?.kind === 'tool' && last.label === label) last.count += 1;
    else steps.push({ kind: 'tool', label, count: 1 });
  });
  addTexts(tools.length);
  return steps;
}

/**
 * Woran der Agent gerade ist: eine Zeile mit dem jüngsten Schritt. Ist die Antwort fertig,
 * bleibt davon nur die Zahl der Schritte; alles Weitere klappt auf.
 */
export function Steps({
  tools,
  interim,
  working,
}: {
  tools: readonly string[];
  interim: readonly InterimText[];
  /** Der Agent arbeitet noch und hat mit der Antwort nicht begonnen. */
  working: boolean;
}) {
  const { t } = useI18n();
  const steps = replySteps(tools, interim, t);
  if (steps.length === 0) return null;
  const tool = steps.findLast((step) => step.kind === 'tool');
  const status = steps.findLast((step) => step.kind === 'text');
  return (
    <Collapsible className="grid min-w-0 gap-2">
      <CollapsibleTrigger className="group/steps inline-flex w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {working ? (
          <LoaderCircle className="size-3 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <Wrench className="size-3 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">
          {working && tool
            ? tool.label
            : t(steps.length === 1 ? 'chat.steps.one' : 'chat.steps', { count: steps.length })}
        </span>
        <ChevronRight
          className="size-3 shrink-0 transition-transform group-data-[state=open]/steps:rotate-90"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="grid gap-1.5 border-l-2 pl-3 text-sm text-muted-foreground">
          {steps.map((step, index) => (
            <li key={index}>
              {step.kind === 'text' ? (
                <Markdown text={step.text} />
              ) : (
                <>
                  {step.label}
                  {step.count > 1 && <span className="opacity-70"> ×{step.count}</span>}
                </>
              )}
            </li>
          ))}
        </ol>
      </CollapsibleContent>
      {working && status && (
        <p className="text-sm text-muted-foreground" role="status">
          {status.text}
        </p>
      )}
    </Collapsible>
  );
}

import {
  Blocks,
  BookOpen,
  Brain,
  ListChecks,
  LockKeyhole,
  MessageCircle,
  SquareTerminal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { groupTools, type ToolGroup } from './tool-groups';

const icons: Record<ToolGroup, LucideIcon> = {
  plan: ListChecks,
  triggers: Zap,
  memory: Brain,
  skills: BookOpen,
  workspace: SquareTerminal,
  vault: LockKeyhole,
  chat: MessageCircle,
  other: Blocks,
};

/** Die Werkzeuge des Agenten, nach Gruppen. */
export function ToolsView({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const tools = useRemote('tools.list', {}, null);
  return (
    <>
      <p className="text-muted-foreground">{t('tools.hint', { name: creatureName })}</p>
      <ErrorNote error={tools.error} />
      <div className="grid items-start gap-4 md:grid-cols-2">
        {groupTools((tools.data ?? []).map((tool) => tool.name)).map(([group, names]) => (
          <Section
            key={group}
            icon={icons[group]}
            title={t(`tools.group.${group}`)}
            description={t(`tools.group.${group}.text`)}
          >
            <ul className="flex flex-wrap gap-1.5">
              {names.map((name) => (
                <li key={name} className="rounded-lg bg-muted px-2 py-1 font-mono text-xs">
                  {name}
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}

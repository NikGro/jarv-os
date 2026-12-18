import {
  Blocks,
  BookOpen,
  Brain,
  CalendarDays,
  Globe,
  ListChecks,
  LockKeyhole,
  MessageCircle,
  Package,
  SquareTerminal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { ConnectorProvider } from '@jarvos/schema';
import { ErrorNote } from '@/components/error-note';
import { ProviderLogo } from '@/components/provider-logo';
import { Section } from '@/components/section';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { Connections } from './Connections';
import { groupTools, type ToolGroup } from './tool-groups';

const icons: Record<ToolGroup, LucideIcon> = {
  plan: ListChecks,
  triggers: Zap,
  memory: Brain,
  skills: BookOpen,
  workspace: SquareTerminal,
  web: Globe,
  collection: Package,
  accounts: CalendarDays,
  vault: LockKeyhole,
  chat: MessageCircle,
  other: Blocks,
};

/** Die Verbindungen zu Konten und die Werkzeuge des Agenten, nach Gruppen. */
export function ToolsView({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const tools = useRemote('tools.list', {}, null);
  return (
    <>
      <p className="text-muted-foreground">{t('tools.hint', { name: creatureName })}</p>
      <Connections creatureName={creatureName} />
      <ErrorNote error={tools.error} />
      <div className="grid items-start gap-4 md:grid-cols-2">
        {groupTools(tools.data ?? []).map(([group, names]) => (
          <Section
            key={group}
            icon={icons[group]}
            title={t(`tools.group.${group}`)}
            description={t(`tools.group.${group}.text`)}
            action={
              group === 'accounts' && (
                <span className="flex gap-1.5">
                  {ConnectorProvider.options.map((provider) => (
                    <ProviderLogo key={provider} provider={provider} />
                  ))}
                </span>
              )
            }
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

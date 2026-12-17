import type { MessageKey } from '@jarvos/i18n';
import { objectsOfKind, summarizeConversations } from '@jarvos/sdk';
import {
  Brain,
  CheckSquare,
  Clock,
  MessageCircle,
  Moon,
  Settings as SettingsIcon,
  Sun,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { ConversationList } from '@/chat/ConversationList';
import { ConnectionBadge } from '@/components/connection-badge';
import { IconButton } from '@/components/icon-button';
import { Creature } from '@/creature/Creature';
import { useMood } from '@/creature/useMood';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { NotificationBell } from '@/notifications/NotificationBell';
import { useNotificationEffects } from '@/notifications/useNotifications';
import { routeHref, useRoute, views, type View } from '@/router';
import { useThemePreference } from '@/theme';
import { useAdoptTimeZone } from '@/time';
import { Automations } from '@/views/Automations';
import { Chat } from '@/views/Chat';
import { Memory } from '@/views/Memory';
import { Settings } from '@/views/Settings';
import { Tasks } from '@/views/Tasks';
import { Workspace } from '@/views/Workspace';

const nav: Record<View, { key: MessageKey; icon: LucideIcon }> = {
  chat: { key: 'nav.chat', icon: MessageCircle },
  tasks: { key: 'nav.tasks', icon: CheckSquare },
  automations: { key: 'nav.automations', icon: Clock },
  workspace: { key: 'nav.workspace', icon: SquareTerminal },
  memory: { key: 'nav.memory', icon: Brain },
  settings: { key: 'nav.settings', icon: SettingsIcon },
};

function ThemeToggle() {
  const { t } = useI18n();
  const { mode, setPreference } = useThemePreference();
  return (
    <IconButton
      icon={mode === 'dark' ? Sun : Moon}
      label={t(mode === 'dark' ? 'settings.appearance.light' : 'settings.appearance.dark')}
      onClick={() => {
        setPreference(mode === 'dark' ? 'light' : 'dark');
      }}
    />
  );
}

function NavLink({ view, active, compact }: { view: View; active: boolean; compact?: boolean }) {
  const { t } = useI18n();
  const { key, icon: Icon } = nav[view];
  return (
    <a
      href={routeHref(view)}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
        compact
          ? 'min-w-0 flex-1 flex-col gap-0.5 rounded-xl px-0.5 py-1.5 text-[10px] aria-[current=page]:text-primary'
          : 'gap-3 rounded-xl px-3 py-2 text-sm hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground',
      )}
    >
      <Icon className={cn('shrink-0', compact ? 'size-5' : 'size-4.5', active && 'text-primary')} />
      <span className="max-w-full truncate">{t(key)}</span>
    </a>
  );
}

export function App() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const route = useRoute();
  const creature = objectsOfKind(objects, 'creature')[0];
  const name = creature?.data.name ?? t('app.name');
  const mood = useMood();
  useAdoptTimeZone();
  const moodLabel = t('creature.label', { name, mood: t(`creature.mood.${mood}`) });
  // Im Chat wacht das Wesen über dem Verlauf; oben in der Leiste steht es dann ruhig.
  const inChat = route.view === 'chat';
  const activeConversation = inChat
    ? (route.param ?? summarizeConversations(objects)[0]?.conversation.id ?? null)
    : null;
  useNotificationEffects(activeConversation);

  return (
    <div className="flex h-dvh">
      <aside className="hidden w-64 shrink-0 flex-col gap-4 border-r bg-card/40 p-3 md:flex">
        <div className="flex items-center gap-2 px-1 pt-1">
          <Creature size={40} mood={mood} label={moodLabel} still={inChat} />
          <div className="grid min-w-0 flex-1 leading-tight">
            <strong className="truncate font-semibold">{name}</strong>
            <ConnectionBadge />
          </div>
          <NotificationBell />
          <ThemeToggle />
        </div>
        <nav className="grid gap-0.5" aria-label={t('nav.label')}>
          {views.map((view) => (
            <NavLink key={view} view={view} active={route.view === view} />
          ))}
        </nav>
        {inChat && (
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto border-t px-1 pt-3">
            <ConversationList activeId={activeConversation} />
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!inChat && (
          <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2 md:hidden">
            <Creature size={34} mood={mood} label={moodLabel} />
            <strong className="min-w-0 flex-1 truncate font-semibold">{name}</strong>
            <ConnectionBadge />
            <NotificationBell />
            <ThemeToggle />
          </header>
        )}

        <main className={cn('min-h-0 flex-1', inChat ? 'overflow-hidden' : 'overflow-y-auto')}>
          {route.view === 'chat' && <Chat creatureName={name} param={route.param} />}
          {route.view === 'tasks' && <Tasks creatureName={name} />}
          {route.view === 'automations' && <Automations creatureName={name} />}
          {route.view === 'workspace' && <Workspace param={route.param} creatureName={name} />}
          {route.view === 'memory' && <Memory param={route.param} />}
          {route.view === 'settings' && <Settings creature={creature} param={route.param} />}
        </main>

        <nav
          className="flex shrink-0 border-t bg-background/90 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden"
          aria-label={t('nav.label')}
        >
          {views.map((view) => (
            <NavLink key={view} view={view} active={route.view === view} compact />
          ))}
        </nav>
      </div>
    </div>
  );
}

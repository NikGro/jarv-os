import { Activity, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { MessageKey } from '@jarvos/i18n';
import { objectsOfKind } from '@jarvos/sdk';
import {
  Blocks,
  Brain,
  MessageCircle,
  Moon,
  Settings as SettingsIcon,
  Sun,
  SquareTerminal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { nativeApp } from '@/app/native';
import { MobileNav } from '@/navigation/MobileNav';
import { ConversationList } from '@/chat/ConversationList';
import { BadgeDot } from '@/components/badge-dot';
import { ConnectionBadge } from '@/components/connection-badge';
import { IconButton } from '@/components/icon-button';
import { Creature } from '@/creature/Creature';
import { Presence } from '@/creature/Presence';
import { useMood } from '@/creature/useMood';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAnnouncements } from '@/notifications/useAnnouncements';
import { routeHref, useRoute, views, type View } from '@/router';
import { useSystem } from '@/system/useSystem';
import { useThemePreference } from '@/theme';
import { useAdoptTimeZone } from '@/time';
import { Triggers } from '@/views/Triggers';
import { activeConversation, Chat } from '@/views/Chat';
import { Memory } from '@/views/Memory';
import { Skills } from '@/views/Skills';
import { Settings } from '@/views/Settings';
import { Workspace } from '@/views/Workspace';

const nav: Record<View, { key: MessageKey; icon: LucideIcon }> = {
  chat: { key: 'nav.chat', icon: MessageCircle },
  triggers: { key: 'nav.triggers', icon: Zap },
  skills: { key: 'nav.skills', icon: Blocks },
  workspace: { key: 'nav.workspace', icon: SquareTerminal },
  memory: { key: 'nav.memory', icon: Brain },
  settings: { key: 'nav.settings', icon: SettingsIcon },
};

function ThemeToggle({ className }: { className?: string }) {
  const { t } = useI18n();
  const { mode, setPreference } = useThemePreference();
  return (
    <IconButton
      className={className}
      icon={mode === 'dark' ? Sun : Moon}
      label={t(mode === 'dark' ? 'settings.appearance.light' : 'settings.appearance.dark')}
      onClick={() => {
        setPreference(mode === 'dark' ? 'light' : 'dark');
      }}
    />
  );
}

function NavLink({ view, active, badge }: { view: View; active: boolean; badge: boolean }) {
  const { t } = useI18n();
  const { key, icon: Icon } = nav[view];
  return (
    <a
      href={routeHref(view)}
      aria-current={active ? 'page' : undefined}
      className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground"
    >
      <Icon className={cn('size-4.5 shrink-0', active && 'text-primary')} />
      <span className="truncate">{t(key)}</span>
      {badge && <BadgeDot label={t('updates.badge')} className="ml-auto" />}
    </a>
  );
}

export function App() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (route.view === 'settings') main.current?.scrollTo(0, 0);
  }, [route.view, route.param]);
  // Besuchte Ansichten behalten ihren Zustand. Unsichtbare Ansichten pausieren ihre Effekte.
  const [visited, setVisited] = useState<Partial<Record<View, string | null>>>({});
  if (visited[route.view] !== route.param) setVisited({ ...visited, [route.view]: route.param });
  // Eine Ansicht gleitet aus der Richtung herein, in der sie in der Navigation liegt.
  const [shown, setShown] = useState({ view: route.view, forward: true });
  if (shown.view !== route.view)
    setShown({
      view: route.view,
      forward: views.indexOf(route.view) > views.indexOf(shown.view),
    });
  const creature = objectsOfKind(objects, 'creature')[0];
  const name = creature?.data.name ?? t('app.name');
  const mood = useMood();
  const system = useSystem();
  const update = Boolean(system?.available ?? nativeApp()?.outdated);
  useAdoptTimeZone();
  const moodLabel = t('creature.label', { name, mood: t(`creature.mood.${mood}`) });
  // Im Chat wacht das Wesen über dem Verlauf; oben in der Leiste steht es dann ruhig.
  const inChat = route.view === 'chat';
  const conversationId = inChat ? (activeConversation(objects, route.param)?.id ?? null) : null;
  useAnnouncements(name);

  return (
    <div className="flex h-(--app-height)">
      <aside className="hidden w-64 shrink-0 flex-col gap-4 border-r bg-card/40 p-3 md:flex">
        <div className="flex items-center gap-2 px-1 pt-1">
          <Creature size={40} mood={mood} label={moodLabel} still={inChat} />
          <Presence name={name} mood={mood} className="flex-1" />
          <ThemeToggle className="-mr-1 shrink-0" />
        </div>
        <nav className="grid gap-0.5" aria-label={t('nav.label')}>
          {views.map((view) => (
            <NavLink
              key={view}
              view={view}
              active={route.view === view}
              badge={update && view === 'settings'}
            />
          ))}
        </nav>
        {inChat && (
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto border-t px-1 pt-3">
            <ConversationList activeId={conversationId} />
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative flex min-h-0 flex-1 flex-col">
          <main
            ref={main}
            style={{ '--view-from': shown.forward ? '0.75rem' : '-0.75rem' } as CSSProperties}
            className={cn('min-h-0 flex-1', inChat ? 'overflow-hidden' : 'overflow-y-auto')}
          >
            {visited.chat !== undefined && (
              <Activity mode={route.view === 'chat' ? 'visible' : 'hidden'}>
                <div className="view">
                  {' '}
                  <Chat creatureName={name} param={visited.chat} />
                </div>
              </Activity>
            )}
            {visited.triggers !== undefined && (
              <Activity mode={route.view === 'triggers' ? 'visible' : 'hidden'}>
                <div className="view">
                  {' '}
                  <Triggers creatureName={name} />
                </div>
              </Activity>
            )}
            {visited.workspace !== undefined && (
              <Activity mode={route.view === 'workspace' ? 'visible' : 'hidden'}>
                <div className="view">
                  {' '}
                  <Workspace param={visited.workspace} creatureName={name} />
                </div>
              </Activity>
            )}
            {visited.skills !== undefined && (
              <Activity mode={route.view === 'skills' ? 'visible' : 'hidden'}>
                <div className="view">
                  {' '}
                  <Skills param={visited.skills} creatureName={name} />
                </div>
              </Activity>
            )}
            {visited.memory !== undefined && (
              <Activity mode={route.view === 'memory' ? 'visible' : 'hidden'}>
                <div className="view">
                  {' '}
                  <Memory param={visited.memory} />
                </div>
              </Activity>
            )}
            {visited.settings !== undefined && (
              <Activity mode={route.view === 'settings' ? 'visible' : 'hidden'}>
                <div className="view">
                  {' '}
                  <Settings
                    creature={creature}
                    param={visited.settings}
                    system={system}
                    update={update}
                  />
                </div>
              </Activity>
            )}
          </main>
          {!inChat && (
            <>
              {/* Mittig über dem Titel, wo auf keiner Seite etwas steht. */}
              <ConnectionBadge className="absolute top-[calc(var(--page-top)-1.25rem)] left-1/2 z-10 -translate-x-1/2 rounded-full bg-background/80 px-2 py-0.5 md:hidden" />
              <div
                aria-hidden="true"
                className="edge edge-top [--under-top:calc(var(--status-bar)-1rem)] md:hidden"
              >
                <span />
              </div>
              <div
                aria-hidden="true"
                className="edge edge-bottom [--under-bottom:var(--nav-height)] md:hidden"
              >
                <span />
              </div>
            </>
          )}
          <MobileNav current={route.view} update={update} />
        </div>
      </div>
    </div>
  );
}

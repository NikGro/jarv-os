import { Activity, useRef, useState } from 'react';
import type { MessageKey } from '@jarvos/i18n';
import { objectsOfKind } from '@jarvos/sdk';
import {
  Blocks,
  Brain,
  MessageCircle,
  Ellipsis,
  Moon,
  Sun,
  SquareTerminal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { ConversationList } from '@/chat/ConversationList';
import { IconButton } from '@/components/icon-button';
import { Creature } from '@/creature/Creature';
import { Presence } from '@/creature/Presence';
import { useMood } from '@/creature/useMood';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import { useAnnouncements } from '@/notifications/useAnnouncements';
import { routeHref, useRoute, views, type View } from '@/router';
import { useThemePreference } from '@/theme';
import { useAdoptTimeZone } from '@/time';
import { useScrollInsets } from '@/useScrollInsets';
import { Triggers } from '@/views/Triggers';
import { activeConversation, Chat } from '@/views/Chat';
import { Memory } from '@/views/Memory';
import { Skills } from '@/views/Skills';
import { Settings } from '@/views/Settings';
import { Workspace } from '@/views/Workspace';

/** Navigation; `short` ist die Beschriftung in der schmalen Leiste am Handy. */
/** `main`: der wichtigste Ort; im Menü unten auf dem Handy ist er immer leicht hervorgehoben. */
const nav: Record<View, { key: MessageKey; short?: MessageKey; icon: LucideIcon; main?: boolean }> =
  {
    chat: { key: 'nav.chat', icon: MessageCircle, main: true },
    triggers: { key: 'nav.triggers', icon: Zap },
    skills: { key: 'nav.skills', icon: Blocks },
    workspace: { key: 'nav.workspace', icon: SquareTerminal },
    memory: { key: 'nav.memory', icon: Brain },
    settings: { key: 'nav.more', icon: Ellipsis },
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

function NavLink({ view, active, compact }: { view: View; active: boolean; compact?: boolean }) {
  const { t } = useI18n();
  const { key, short, icon: Icon, main = false } = nav[view];
  return (
    <a
      href={routeHref(view, view === 'settings' ? 'more' : undefined)}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
        compact
          ? 'group min-w-0 flex-1 flex-col gap-1 rounded-2xl py-1.5 text-[10px] aria-[current=page]:font-semibold aria-[current=page]:text-foreground'
          : 'gap-3 rounded-xl px-3 py-2 text-sm hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground',
      )}
    >
      {compact ? (
        // Auf dem Handy trägt das aktive Symbol eine Pille in der Farbe des Wesens; das Symbol
        // des Chats hat diese Farbe immer, damit er als Hauptort auffällt.
        <span className="grid h-7 w-12 max-w-full place-items-center rounded-full transition-colors group-aria-[current=page]:bg-primary/15">
          <Icon className={cn('size-5 shrink-0', (active || main) && 'text-primary')} />
        </span>
      ) : (
        <Icon className={cn('size-4.5 shrink-0', active && 'text-primary')} />
      )}
      <span className="max-w-full truncate">{t(compact && short ? short : key)}</span>
    </a>
  );
}

export function App() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const route = useRoute();
  // Besuchte Ansichten behalten ihren Zustand. Unsichtbare Ansichten pausieren ihre Effekte.
  const [visited, setVisited] = useState<Partial<Record<View, string | null>>>({});
  if (visited[route.view] !== route.param) setVisited({ ...visited, [route.view]: route.param });
  const creature = objectsOfKind(objects, 'creature')[0];
  const name = creature?.data.name ?? t('app.name');
  const mood = useMood();
  useAdoptTimeZone();
  const moodLabel = t('creature.label', { name, mood: t(`creature.mood.${mood}`) });
  // Im Chat wacht das Wesen über dem Verlauf; oben in der Leiste steht es dann ruhig.
  const inChat = route.view === 'chat';
  const viewport = useRef<HTMLElement>(null);
  const top = useRef<HTMLElement>(null);
  const bottom = useRef<HTMLElement>(null);
  useScrollInsets(viewport, top, bottom, !inChat);
  const conversationId = inChat ? (activeConversation(objects, route.param)?.id ?? null) : null;
  useAnnouncements(name);

  return (
    <div className="flex h-dvh">
      <aside className="hidden w-64 shrink-0 flex-col gap-4 border-r bg-card/40 p-3 md:flex">
        <div className="flex items-center gap-2 px-1 pt-1">
          <Creature size={40} mood={mood} label={moodLabel} still={inChat} />
          <Presence name={name} mood={mood} className="flex-1" />
          <ThemeToggle className="-mr-1 shrink-0" />
        </div>
        <nav className="grid gap-0.5" aria-label={t('nav.label')}>
          {views.map((view) => (
            <NavLink key={view} view={view} active={route.view === view} />
          ))}
        </nav>
        {inChat && (
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto border-t px-1 pt-3">
            <ConversationList activeId={conversationId} creatureName={name} />
          </div>
        )}
      </aside>

      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          !inChat &&
            'max-md:grid max-md:grid-cols-[minmax(0,1fr)] max-md:grid-rows-[auto_minmax(0,1fr)_auto]',
        )}
      >
        {!inChat && (
          <header
            ref={top}
            data-edge="top"
            className="scroll-edge z-10 col-start-1 row-start-1 flex shrink-0 items-center gap-2 px-3 py-2 md:hidden"
          >
            <Creature size={34} mood={mood} label={moodLabel} />
            <Presence name={name} mood={mood} className="flex-1" />
            <ThemeToggle />
          </header>
        )}

        <main
          ref={viewport}
          className={cn(
            'min-h-0 flex-1',
            inChat
              ? 'overflow-hidden'
              : 'scroll-insets overflow-y-auto max-md:col-start-1 max-md:row-span-3 max-md:row-start-1',
          )}
        >
          {visited.chat !== undefined && (
            <Activity mode={route.view === 'chat' ? 'visible' : 'hidden'}>
              <Chat creatureName={name} param={visited.chat} />
            </Activity>
          )}
          {visited.triggers !== undefined && (
            <Activity mode={route.view === 'triggers' ? 'visible' : 'hidden'}>
              <Triggers creatureName={name} />
            </Activity>
          )}
          {visited.workspace !== undefined && (
            <Activity mode={route.view === 'workspace' ? 'visible' : 'hidden'}>
              <Workspace param={visited.workspace} creatureName={name} />
            </Activity>
          )}
          {visited.skills !== undefined && (
            <Activity mode={route.view === 'skills' ? 'visible' : 'hidden'}>
              <Skills param={visited.skills} creatureName={name} />
            </Activity>
          )}
          {visited.memory !== undefined && (
            <Activity mode={route.view === 'memory' ? 'visible' : 'hidden'}>
              <Memory param={visited.memory} />
            </Activity>
          )}
          {visited.settings !== undefined && (
            <Activity mode={route.view === 'settings' ? 'visible' : 'hidden'}>
              <Settings creature={creature} param={visited.settings} />
            </Activity>
          )}
        </main>

        <nav
          ref={bottom}
          data-edge="bottom"
          className="scroll-edge z-10 col-start-1 row-start-3 flex shrink-0 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
          aria-label={t('nav.label')}
        >
          {(['chat', 'triggers', 'workspace', 'settings'] as const).map((view) => (
            <NavLink
              key={view}
              view={view}
              active={
                route.view === view ||
                (view === 'settings' && (route.view === 'skills' || route.view === 'memory'))
              }
              compact
            />
          ))}
        </nav>
      </div>
    </div>
  );
}

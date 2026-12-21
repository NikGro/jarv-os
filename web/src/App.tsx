import { Activity, useLayoutEffect, useRef, useState } from 'react';
import type { MessageKey } from '@jarvos/i18n';
import { objectsOfKind } from '@jarvos/sdk';
import {
  Blocks,
  Brain,
  Ellipsis,
  MessageCircle,
  Moon,
  Settings as SettingsIcon,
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
import { Triggers } from '@/views/Triggers';
import { activeConversation, Chat } from '@/views/Chat';
import { Memory } from '@/views/Memory';
import { Skills } from '@/views/Skills';
import { Settings } from '@/views/Settings';
import { Workspace } from '@/views/Workspace';

/** `main`: der wichtigste Ort; im Menü unten auf dem Handy ist er immer leicht hervorgehoben. */
const nav: Record<View, { key: MessageKey; icon: LucideIcon; main?: boolean }> = {
  chat: { key: 'nav.chat', icon: MessageCircle, main: true },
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

function NavLink({ view, active, compact }: { view: View; active: boolean; compact?: boolean }) {
  const { t } = useI18n();
  const more = compact && view === 'settings';
  const { key, icon, main = false } = nav[view];
  const Icon = more ? Ellipsis : icon;
  return (
    <a
      href={routeHref(view)}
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
      <span className="max-w-full truncate">{t(more ? 'nav.more' : key)}</span>
    </a>
  );
}

const mobileViews = ['chat', 'triggers', 'workspace'] as const;
const moreViews = ['skills', 'memory', 'settings'] as const;

function MobileNav({ current }: { current: View }) {
  const { t } = useI18n();
  const moreActive = moreViews.some((view) => view === current);
  return (
    <nav
      className="shrink-0 px-3 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:hidden"
      aria-label={t('nav.label')}
    >
      <div className="mx-auto flex max-w-md items-stretch rounded-3xl border bg-card p-1 shadow-sm">
        {mobileViews.map((view) => (
          <NavLink key={view} view={view} active={current === view} compact />
        ))}
        <NavLink view="settings" active={moreActive} compact />
      </div>
    </nav>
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
  const creature = objectsOfKind(objects, 'creature')[0];
  const name = creature?.data.name ?? t('app.name');
  const mood = useMood();
  useAdoptTimeZone();
  const moodLabel = t('creature.label', { name, mood: t(`creature.mood.${mood}`) });
  // Im Chat wacht das Wesen über dem Verlauf; oben in der Leiste steht es dann ruhig.
  const inChat = route.view === 'chat';
  const navigation = <MobileNav current={route.view} />;
  useLayoutEffect(() => {
    const node = main.current;
    const frame = node?.parentElement;
    if (inChat || !node || !frame) return;
    const update = () => {
      frame.dataset.top = String(node.scrollTop > 1);
      frame.dataset.bottom = String(node.scrollTop + node.clientHeight < node.scrollHeight - 1);
    };
    const resize = new ResizeObserver(update);
    const refresh = () => {
      resize.disconnect();
      resize.observe(node);
      for (const child of node.children) resize.observe(child);
      update();
    };
    const mutation = new MutationObserver(refresh);
    mutation.observe(node, { childList: true });
    refresh();
    node.addEventListener('scroll', update, { passive: true });
    return () => {
      resize.disconnect();
      mutation.disconnect();
      node.removeEventListener('scroll', update);
    };
  }, [inChat, route.view]);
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

      <div className="flex min-w-0 flex-1 flex-col">
        {!inChat && (
          <header className="flex shrink-0 items-center gap-2 px-3 py-2 md:hidden">
            <Creature size={34} mood={mood} label={moodLabel} />
            <Presence name={name} mood={mood} className="flex-1" />
            <ThemeToggle />
          </header>
        )}

        <div
          className={cn(
            'relative flex min-h-0 flex-1 flex-col',
            !inChat && 'scroll-edges mobile-edges',
          )}
        >
          <main
            ref={main}
            className={cn('min-h-0 flex-1', inChat ? 'overflow-hidden' : 'overflow-y-auto')}
          >
            {visited.chat !== undefined && (
              <Activity mode={route.view === 'chat' ? 'visible' : 'hidden'}>
                <Chat creatureName={name} param={visited.chat} navigation={inChat && navigation} />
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
        </div>

        {!inChat && navigation}
      </div>
    </div>
  );
}

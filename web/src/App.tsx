import type { MessageKey } from '@jarvos/i18n';
import { objectsOfKind } from '@jarvos/sdk';
import { ConversationList } from './chat/ConversationList.js';
import { summarizeConversations } from './chat/conversations.js';
import { ConnectionBadge, IconButton } from './components.js';
import { Creature } from './creature/Creature.js';
import { useMood } from './creature/useMood.js';
import { useI18n } from './i18n.js';
import { Icon, type IconName } from './icons.js';
import { NotificationBell } from './notifications/NotificationBell.js';
import { useNotificationEffects } from './notifications/useNotifications.js';
import { useJarvState } from './jarv.js';
import { routeHref, useRoute, views, type View } from './router.js';
import { useThemePreference } from './theme.js';
import { useAdoptTimeZone } from './time.js';
import { Chat } from './views/Chat.js';
import { Automations } from './views/Automations.js';
import { Lists } from './views/Lists.js';
import { Memory } from './views/Memory.js';
import { Settings } from './views/Settings.js';
import { Tasks } from './views/Tasks.js';
import { Workspace } from './views/Workspace.js';

const nav: Record<View, { key: MessageKey; icon: IconName }> = {
  chat: { key: 'nav.chat', icon: 'chat' },
  tasks: { key: 'nav.tasks', icon: 'tasks' },
  lists: { key: 'nav.lists', icon: 'lists' },
  automations: { key: 'nav.automations', icon: 'clock' },
  workspace: { key: 'nav.workspace', icon: 'terminal' },
  memory: { key: 'nav.memory', icon: 'memory' },
  settings: { key: 'nav.settings', icon: 'settings' },
};

function ThemeToggle() {
  const { t } = useI18n();
  const { mode, setPreference } = useThemePreference();
  return (
    <IconButton
      icon={mode === 'dark' ? 'sun' : 'moon'}
      label={t(mode === 'dark' ? 'settings.appearance.light' : 'settings.appearance.dark')}
      onClick={() => {
        setPreference(mode === 'dark' ? 'light' : 'dark');
      }}
    />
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
  // Im Chat wacht das Wesen am Eingabefeld; oben steht es dann ruhig als Erkennungszeichen.
  const resting = route.view === 'chat';
  const activeConversation =
    route.view === 'chat'
      ? (route.param ?? summarizeConversations(objects)[0]?.conversation.id ?? null)
      : null;
  useNotificationEffects(activeConversation);

  const navLinks = views.map((view) => (
    <a
      key={view}
      href={routeHref(view)}
      aria-current={route.view === view ? 'page' : undefined}
      title={t(nav[view].key)}
    >
      <Icon name={nav[view].icon} />
      <span>{t(nav[view].key)}</span>
    </a>
  ));

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <Creature size={40} mood={mood} label={moodLabel} still={resting} />
          <div className="brand-name">
            <strong>{name}</strong>
            <ConnectionBadge />
          </div>
          <NotificationBell />
          <ThemeToggle />
        </div>
        <nav className="side-nav" aria-label={t('nav.label')}>
          {navLinks}
        </nav>
        {route.view === 'chat' && (
          <div className="sidebar-section">
            <ConversationList activeId={activeConversation} />
          </div>
        )}
      </aside>

      <header className="topbar">
        <Creature size={34} mood={mood} label={moodLabel} still={resting} />
        <strong>{name}</strong>
        <ConnectionBadge />
        <NotificationBell />
        <ThemeToggle />
      </header>

      <main className={`content view-${route.view}`}>
        {route.view === 'chat' && <Chat creatureName={name} param={route.param} />}
        {route.view === 'tasks' && <Tasks creatureName={name} />}
        {route.view === 'lists' && <Lists />}
        {route.view === 'automations' && <Automations creatureName={name} />}
        {route.view === 'workspace' && <Workspace param={route.param} creatureName={name} />}
        {route.view === 'memory' && <Memory param={route.param} />}
        {route.view === 'settings' && <Settings creature={creature} />}
      </main>

      <nav className="bottom-nav" aria-label={t('nav.label')}>
        {navLinks}
      </nav>
    </div>
  );
}

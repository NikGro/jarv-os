import type { MessageKey } from '@jarvos/i18n';
import { objectsOfKind } from '@jarvos/sdk';
import { useEffect, useState } from 'react';
import { useI18n } from './i18n.js';
import { useJarvState } from './jarv.js';
import { useThemePreference } from './theme.js';
import { Lists } from './views/Lists.js';
import { Settings } from './views/Settings.js';
import { Tasks } from './views/Tasks.js';

const views = ['tasks', 'lists', 'settings'] as const;
type View = (typeof views)[number];
const navKeys: Record<View, MessageKey> = {
  tasks: 'nav.tasks',
  lists: 'nav.lists',
  settings: 'nav.settings',
};

function viewFromHash(): View {
  return views.find((v) => `#${v}` === location.hash) ?? 'tasks';
}

export function App() {
  const { t } = useI18n();
  const { status, objects } = useJarvState();
  const { mode, setPreference } = useThemePreference();
  const [view, setView] = useState(viewFromHash);
  const creature = objectsOfKind(objects, 'creature')[0];
  const name = creature?.data.name ?? t('app.name');

  useEffect(() => {
    const onHashChange = () => {
      setView(viewFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="orb" aria-hidden="true" />
        <div
          className="status"
          title={t(status === 'online' ? 'connection.online' : 'connection.offline')}
        >
          <span className={`dot ${status}`} />
          {status !== 'online' && <span className="muted">{t('connection.offline')}</span>}
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label={t(mode === 'dark' ? 'settings.appearance.light' : 'settings.appearance.dark')}
          onClick={() => {
            setPreference(mode === 'dark' ? 'light' : 'dark');
          }}
        >
          {mode === 'dark' ? '☀' : '☾'}
        </button>
      </header>

      <main>
        <h1 className="greeting">{t('greeting', { name })}</h1>
        {view === 'tasks' && <Tasks creatureName={name} />}
        {view === 'lists' && <Lists />}
        {view === 'settings' && <Settings creature={creature} />}
      </main>

      <nav className="nav" aria-label={t('app.name')}>
        {views.map((v) => (
          <a key={v} href={`#${v}`} aria-current={view === v ? 'page' : undefined}>
            {t(navKeys[v])}
          </a>
        ))}
      </nav>
    </div>
  );
}

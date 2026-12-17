import type { MessageKey } from '@jarvos/i18n';
import { useI18n } from '../i18n.js';
import { JournalView } from '../memory/JournalView.js';
import { NotebookView } from '../memory/NotebookView.js';
import { PillarEditor } from '../memory/PillarEditor.js';
import { routeHref } from '../router.js';

const tabs = ['character', 'user', 'journal', 'notebook'] as const;
type Tab = (typeof tabs)[number];
const tabKeys: Record<Tab, MessageKey> = {
  character: 'memory.tab.character',
  user: 'memory.tab.user',
  journal: 'memory.tab.journal',
  notebook: 'memory.tab.notebook',
};

/** Unterpfad `notebook/<datei>` wählt Reiter und Datei. */
function parseParam(param: string | null): { tab: Tab; rest: string | null } {
  const [first = '', ...rest] = (param ?? '').split('/');
  const tab = tabs.find((t) => t === first) ?? 'character';
  return { tab, rest: rest.length > 0 ? rest.join('/') : null };
}

/** Das Gedächtnis des Agenten: Charakter, Nutzer, Journal und Notizbuch. */
export function Memory({ param }: { param: string | null }) {
  const { t } = useI18n();
  const { tab, rest } = parseParam(param);

  return (
    <div className={`page memory${tab === 'notebook' ? ' wide' : ''}`}>
      <header className="view-header">
        <h1>{t('memory.title')}</h1>
      </header>
      <nav className="tabs" aria-label={t('memory.title')}>
        {tabs.map((value) => (
          <a
            key={value}
            href={routeHref('memory', value)}
            aria-current={tab === value ? 'page' : undefined}
          >
            {t(tabKeys[value])}
          </a>
        ))}
      </nav>
      {tab === 'character' && <PillarEditor key="character" pillar="character" />}
      {tab === 'user' && <PillarEditor key="user" pillar="user" />}
      {tab === 'journal' && <JournalView />}
      {tab === 'notebook' && <NotebookView path={rest} />}
    </div>
  );
}

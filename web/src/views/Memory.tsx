import type { MessageKey } from '@jarvos/i18n';
import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { JournalView } from '@/memory/JournalView';
import { NotebookView } from '@/memory/NotebookView';
import { PillarEditor } from '@/memory/PillarEditor';
import { routeHref } from '@/router';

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
    <Page wide={tab === 'notebook'}>
      <PageHeader title={t('memory.title')} />
      <TabLinks
        label={t('memory.title')}
        tabs={tabs.map((value) => ({
          href: routeHref('memory', value),
          label: t(tabKeys[value]),
          active: tab === value,
        }))}
      />
      {tab === 'character' && <PillarEditor key="character" pillar="character" />}
      {tab === 'user' && <PillarEditor key="user" pillar="user" />}
      {tab === 'journal' && <JournalView />}
      {tab === 'notebook' && <NotebookView path={rest} />}
    </Page>
  );
}

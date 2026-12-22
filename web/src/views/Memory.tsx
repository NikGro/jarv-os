import type { MessageKey } from '@jarvos/i18n';
import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { Decisions } from '@/memory/Decisions';
import { JournalView } from '@/memory/JournalView';
import { PillarEditor } from '@/memory/PillarEditor';
import { routeHref } from '@/router';

const tabs = ['character', 'user', 'memory', 'decisions'] as const;
type Tab = (typeof tabs)[number];
const tabKeys: Record<Tab, MessageKey> = {
  character: 'memory.tab.character',
  user: 'memory.tab.user',
  memory: 'memory.tab.memory',

  decisions: 'memory.tab.decisions',
};

/** Das Gedächtnis des Agenten: Charakter, Nutzer, Regeln und Journal. */
export function Memory({ param }: { param: string | null }) {
  const { t } = useI18n();
  const tab =
    param === 'journal'
      ? 'journal'
      : param === 'rules'
        ? 'decisions'
        : (tabs.find((value) => value === param) ?? 'character');

  return (
    <Page>
      <PageHeader title={t('memory.title')} back={routeHref('settings')} />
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
      {tab === 'memory' && <PillarEditor key="memory" pillar="memory" />}
      {tab === 'journal' && <JournalView />}
      {tab === 'decisions' && <Decisions />}
    </Page>
  );
}

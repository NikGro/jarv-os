import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { routeHref } from '@/router';
import { CatalogView } from '@/skills/CatalogView';
import { SkillsView } from '@/skills/SkillsView';
import { ToolsView } from '@/skills/ToolsView';

type SkillsTab = 'library' | 'catalog' | 'tools';

/** Unterpfad: `catalog` oder `tools`, sonst `library/<name>` für einen Skill. */
function parseParam(param: string | null): { tab: SkillsTab; skill: string | null } {
  const [first = '', name = ''] = (param ?? '').split('/');
  if (first === 'tools' || first === 'catalog') return { tab: first, skill: null };
  return { tab: 'library', skill: first === 'library' && name ? name : null };
}

/** Was der Agent kann: seine Skills, der Katalog zum Übernehmen und seine Werkzeuge. */
export function Skills({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const { tab, skill } = parseParam(param);
  return (
    <Page wide>
      <PageHeader title={t('skills.title')} />
      <TabLinks
        label={t('skills.title')}
        tabs={[
          {
            href: routeHref('skills'),
            label: t('skills.tab.skills'),
            active: tab === 'library',
          },
          {
            href: routeHref('skills', 'catalog'),
            label: t('skills.tab.catalog'),
            active: tab === 'catalog',
          },
          {
            href: routeHref('skills', 'tools'),
            label: t('skills.tab.tools'),
            active: tab === 'tools',
          },
        ]}
      />
      {tab === 'library' ? (
        <SkillsView selected={skill} creatureName={creatureName} />
      ) : tab === 'catalog' ? (
        <CatalogView creatureName={creatureName} />
      ) : (
        <ToolsView creatureName={creatureName} />
      )}
    </Page>
  );
}

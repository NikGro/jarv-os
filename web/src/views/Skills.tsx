import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { routeHref } from '@/router';
import { CatalogView } from '@/skills/CatalogView';
import { SkillsView } from '@/skills/SkillsView';
import { Connections } from '@/skills/Connections';

/** Was der Agent kann: seine Skills, der Katalog zum Übernehmen und seine Werkzeuge. */
export function Skills({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const [section, name] = (param ?? '').split('/');
  const tools = section === 'tools';
  const catalog = section === 'catalog' || (tools && name === 'catalog');
  const skill = section === 'library' && name ? name : null;
  return (
    <Page wide>
      <PageHeader title={t('skills.title')} />
      <TabLinks
        label={t('skills.title')}
        tabs={[
          {
            href: routeHref('skills'),
            label: t('skills.tab.skills'),
            active: !tools,
          },
          {
            href: routeHref('skills', 'tools'),
            label: t('skills.tab.tools'),
            active: tools,
          },
        ]}
      />
      <a
        className="inline-flex w-fit items-center gap-2 rounded-xl bg-secondary px-4 py-2 text-sm font-medium hover:bg-muted"
        href={routeHref(
          'skills',
          tools ? (catalog ? 'tools' : 'tools/catalog') : catalog ? null : 'catalog',
        )}
      >
        {catalog ? t('common.back') : t('skills.tab.catalog')}
      </a>
      {tools ? (
        <Connections creatureName={creatureName} catalog={catalog} />
      ) : catalog ? (
        <CatalogView creatureName={creatureName} />
      ) : (
        <SkillsView selected={skill} creatureName={creatureName} />
      )}
    </Page>
  );
}

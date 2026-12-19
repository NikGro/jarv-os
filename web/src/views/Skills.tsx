import { Plus, X } from 'lucide-react';
import { IconButton } from '@/components/icon-button';
import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { navigate, routeHref } from '@/router';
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
      <div className="flex min-w-0 items-center justify-between gap-3">
        <TabLinks
          className="min-w-0"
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
        <IconButton
          icon={catalog ? X : Plus}
          variant={catalog ? 'secondary' : 'default'}
          className={
            catalog ? 'text-foreground' : 'text-primary-foreground hover:text-primary-foreground'
          }
          label={t(catalog ? 'skills.catalog.close' : 'skills.catalog.open')}
          aria-expanded={catalog}
          onClick={() => {
            navigate(
              'skills',
              tools ? (catalog ? 'tools' : 'tools/catalog') : catalog ? null : 'catalog',
            );
          }}
        />
      </div>
      {tools ? (
        <Connections catalog={catalog} />
      ) : catalog ? (
        <CatalogView creatureName={creatureName} />
      ) : (
        <SkillsView selected={skill} creatureName={creatureName} />
      )}
    </Page>
  );
}

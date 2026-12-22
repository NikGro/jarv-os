import { Library, X } from 'lucide-react';
import { IconButton } from '@/components/icon-button';
import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { navigate, routeHref } from '@/router';
import { CatalogView } from '@/skills/CatalogView';
import { SkillsView } from '@/skills/SkillsView';
import { Connections } from '@/skills/Connections';
import { CustomMcp, ToolCatalog } from '@/skills/ToolCatalog';

/** Was der Agent kann: seine Skills, der Katalog zum Übernehmen und seine Werkzeuge. */
export function Skills({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const [section, name] = (param ?? '').split('/');
  const tools = section === 'tools';
  const catalog = section === 'catalog' || (tools && name === 'catalog');
  const skill = section === 'library' && name ? name : null;
  if (tools && name === 'custom')
    return (
      <Page>
        <PageHeader title={t('mcp.custom')} back={routeHref('skills', 'tools/catalog')} />
        <CustomMcp />
      </Page>
    );
  return (
    <Page wide>
      <PageHeader title={t('skills.title')} back={routeHref('settings')} />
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
          icon={catalog ? X : Library}
          variant="secondary"
          className="border text-foreground"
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
        catalog ? (
          <ToolCatalog />
        ) : (
          <Connections />
        )
      ) : catalog ? (
        <CatalogView creatureName={creatureName} />
      ) : (
        <SkillsView selected={skill} creatureName={creatureName} />
      )}
    </Page>
  );
}

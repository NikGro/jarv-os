import { Library, X } from 'lucide-react';
import { IconButton } from '@/components/icon-button';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { CatalogView } from '@/skills/CatalogView';
import { Connections } from '@/skills/Connections';
import { ConnectorCatalog, CustomMcp } from '@/skills/ConnectorCatalog';
import { openSkills, skillsHref } from '@/skills/links';
import { ProgramCatalog } from '@/skills/ProgramCatalog';
import { Programs } from '@/skills/Programs';
import { SkillsView } from '@/skills/SkillsView';

const AREAS = ['skills', 'connectors', 'tools'] as const;

/**
 * Was der Agent kann, in drei Bereichen: Skills, Konnektoren und Tools. Jeder zeigt zuerst, was
 * da ist, und hinter demselben Knopf seinen Katalog.
 */
export function SkillsTab({ path, creatureName }: { path: string; creatureName: string }) {
  const { t } = useI18n();
  const [first = '', second = ''] = path.split('/');
  const area = AREAS.find((name) => name === first) ?? 'skills';
  const home = area === 'skills' ? undefined : area;
  const page = area === 'skills' ? first : second;
  const catalog = page === 'catalog';

  if (area === 'connectors' && page === 'custom') return <CustomMcp />;
  return (
    <>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <TabLinks
          className="min-w-0"
          label={t('skills.title')}
          tabs={AREAS.map((name) => ({
            href: skillsHref(name === 'skills' ? undefined : name),
            label: t(`skills.tab.${name}`),
            active: area === name,
          }))}
        />
        <IconButton
          icon={catalog ? X : Library}
          variant="secondary"
          className="border text-foreground"
          label={t(catalog ? 'skills.catalog.close' : 'skills.catalog.open')}
          aria-expanded={catalog}
          onClick={() => {
            openSkills(catalog ? home : [home, 'catalog'].filter(Boolean).join('/'));
          }}
        />
      </div>
      {area === 'connectors' ? (
        catalog ? (
          <ConnectorCatalog />
        ) : (
          <Connections />
        )
      ) : area === 'tools' ? (
        catalog ? (
          <ProgramCatalog />
        ) : (
          <Programs creatureName={creatureName} />
        )
      ) : catalog ? (
        <CatalogView creatureName={creatureName} />
      ) : (
        <SkillsView
          selected={first === 'library' && second ? second : null}
          creatureName={creatureName}
        />
      )}
    </>
  );
}

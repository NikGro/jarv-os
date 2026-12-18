import { Page, PageHeader } from '@/components/page';
import { TabLinks } from '@/components/tab-links';
import { useI18n } from '@/i18n';
import { routeHref } from '@/router';
import { SkillsView } from '@/skills/SkillsView';
import { ToolsView } from '@/skills/ToolsView';

/** Unterpfad: `tools` für die Werkzeuge, sonst `library/<name>` für einen Skill. */
function parseParam(param: string | null): { tab: 'library' | 'tools'; skill: string | null } {
  const [first = '', name = ''] = (param ?? '').split('/');
  if (first === 'tools') return { tab: 'tools', skill: null };
  return { tab: 'library', skill: first === 'library' && name ? name : null };
}

/** Was der Agent kann: seine Skills und seine Werkzeuge. */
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
            href: routeHref('skills', 'tools'),
            label: t('skills.tab.tools'),
            active: tab === 'tools',
          },
        ]}
      />
      {tab === 'library' ? (
        <SkillsView selected={skill} creatureName={creatureName} />
      ) : (
        <ToolsView creatureName={creatureName} />
      )}
    </Page>
  );
}

import { SquareTerminal } from 'lucide-react';
import { Page, PageHeader } from '@/components/page';
import { Section } from '@/components/section';
import { TabLinks } from '@/components/tab-links';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { routeHref } from '@/router';
import { SkillsTab } from '@/skills/SkillsTab';
import { CommandLog } from '@/workspace/CommandLog';
import { Desktop } from '@/workspace/Desktop';
import { FileView, FolderView } from '@/workspace/Files';
import { parseWorkspaceParam, WORKSPACE_TABS } from '@/workspace/paths';
import { Watchers } from '@/workspace/Watchers';

/**
 * Der Arbeitsplatz des Agenten: seine Dateien, im Terminal, was er gerade ausführt, unter
 * „Desktop“, was sein Browser zeigt, unter „Wächter“ die Wächter von Jarv-OS und die Helfer und
 * Prozesse des Agenten, unter „Skills & Tools“, was er kann. Eine eigene Shell gibt es bewusst
 * nicht: Alles läuft über den Agenten, damit es auf den Wegen von Jarv-OS bleibt.
 */
export function Workspace({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const parsed = parseWorkspaceParam(param);
  const { tab, folder, file, skills } = parsed;
  const status = useRemote('workspace.status', {}, null);
  const state = status.data?.state;

  // Ohne Arbeitsplatz gibt es keine Dateien und Befehle; Wächter und Skills gibt es trotzdem.
  const independent = tab === 'watchers' || tab === 'skills';
  const unavailable = (state === 'missing' || state === 'offline') && !independent;

  return (
    <Page wide>
      <PageHeader title={t('workspace.title')} />
      <TabLinks
        label={t('workspace.title')}
        tabs={WORKSPACE_TABS.map((id) => ({
          href: routeHref('workspace', id),
          label: t(`workspace.tab.${id}`),
          active: tab === id,
        }))}
      />
      {unavailable ? (
        <Section
          icon={SquareTerminal}
          title={t(`workspace.${state}.title`)}
          description={t(`workspace.${state}.text`)}
          action={
            state === 'offline' && (
              <Button variant="secondary" size="sm" onClick={status.reload}>
                {t('workspace.offline.retry')}
              </Button>
            )
          }
        />
      ) : tab === 'watchers' ? (
        <Watchers creatureName={creatureName} />
      ) : tab === 'skills' ? (
        <SkillsTab path={skills} creatureName={creatureName} />
      ) : tab === 'desktop' ? (
        <Desktop creatureName={creatureName} />
      ) : tab === 'terminal' ? (
        <CommandLog creatureName={creatureName} />
      ) : file ? (
        <FileView key={file} path={file} />
      ) : (
        <FolderView path={folder} />
      )}
    </Page>
  );
}

import { SquareTerminal } from 'lucide-react';
import { Page, PageHeader } from '@/components/page';
import { Section } from '@/components/section';
import { TabLinks } from '@/components/tab-links';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { routeHref } from '@/router';
import { CommandLog } from '@/workspace/CommandLog';
import { FileView, FolderView } from '@/workspace/Files';
import { parseWorkspaceParam } from '@/workspace/paths';
import { Watchers } from '@/workspace/Watchers';

/**
 * Der Arbeitsplatz des Agenten: seine Dateien, im Terminal, was er gerade ausführt, und
 * unter „Wächter“ die Wächter von Jarv-OS und die Helfer und Prozesse des Agenten. Eine eigene Shell gibt es bewusst
 * nicht: Alles läuft über den Agenten, damit es auf den Wegen von Jarv-OS bleibt.
 */
export function Workspace({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const parsed = parseWorkspaceParam(param);
  const { tab, folder, file } = parsed;
  const status = useRemote('workspace.status', {}, null);
  const state = status.data?.state;

  // Ohne Arbeitsplatz gibt es keine Dateien und Befehle; Helfer und Wächter gibt es trotzdem.
  const unavailable = (state === 'missing' || state === 'offline') && tab !== 'watchers';

  return (
    <Page wide>
      <PageHeader title={t('workspace.title')} />
      <p className="-mt-2 text-muted-foreground">{t('workspace.hint', { name: creatureName })}</p>
      <TabLinks
        label={t('workspace.title')}
        tabs={[
          {
            href: routeHref('workspace', 'files'),
            label: t('workspace.tab.files'),
            active: tab === 'files',
          },
          {
            href: routeHref('workspace', 'terminal'),
            label: t('workspace.tab.terminal'),
            active: tab === 'terminal',
          },
          {
            href: routeHref('workspace', 'watchers'),
            label: t('workspace.tab.watchers'),
            active: tab === 'watchers',
          },
        ]}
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

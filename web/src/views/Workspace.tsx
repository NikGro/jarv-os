import { SquareTerminal } from 'lucide-react';
import { Page, PageHeader } from '@/components/page';
import { Section } from '@/components/section';
import { TabLinks } from '@/components/tab-links';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { routeHref } from '@/router';
import { Background } from '@/workspace/Background';
import { CommandLog } from '@/workspace/CommandLog';
import { FileView, FolderView } from '@/workspace/Files';
import { parseWorkspaceParam } from '@/workspace/paths';

/**
 * Der Arbeitsplatz des Agenten: seine Dateien, im Terminal, was er gerade ausführt, und
 * unter „Subagenten“ seine Helfer, Prozesse und Wächter. Eine eigene Shell gibt es bewusst
 * nicht: Alles läuft über den Agenten, damit es auf den Wegen von Jarv-OS bleibt.
 */
export function Workspace({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const parsed = parseWorkspaceParam(param);
  const { tab, folder, file } = parsed;
  const status = useRemote('workspace.status', {}, null);
  const state = status.data?.state;

  // Ohne Arbeitsplatz gibt es keine Dateien und Befehle; Helfer und Wächter gibt es trotzdem.
  const unavailable = (state === 'missing' || state === 'offline') && tab !== 'background';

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
            href: routeHref('workspace', 'background'),
            label: t('workspace.tab.background'),
            active: tab === 'background',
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
      ) : tab === 'background' ? (
        <Background creatureName={creatureName} />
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

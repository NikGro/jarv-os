import { SquareTerminal } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useAdvancedMode } from '@/advanced';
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

// xterm.js lädt erst, wenn jemand die Shell öffnet.
const Terminal = lazy(() => import('@/workspace/Terminal'));

/**
 * Der Arbeitsplatz des Agenten: seine Dateien und im Terminal, was er gerade ausführt.
 * Im erweiterten Modus bearbeitet man Dateien selbst und hat eine eigene Shell.
 */
export function Workspace({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const [advanced] = useAdvancedMode();
  const parsed = parseWorkspaceParam(param);
  const { folder, file } = parsed;
  const tab = parsed.tab === 'shell' && !advanced ? 'terminal' : parsed.tab;
  const status = useRemote('workspace.status', {}, null);
  const state = status.data?.state;

  return (
    <Page wide>
      <PageHeader title={t('workspace.title')} />
      <p className="-mt-2 text-muted-foreground">{t('workspace.hint', { name: creatureName })}</p>
      {state === 'missing' || state === 'offline' ? (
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
      ) : (
        <>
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
              ...(advanced
                ? [
                    {
                      href: routeHref('workspace', 'shell'),
                      label: t('workspace.tab.shell'),
                      active: tab === 'shell',
                    },
                  ]
                : []),
            ]}
          />
          {tab === 'terminal' ? (
            <CommandLog creatureName={creatureName} />
          ) : tab === 'shell' ? (
            <Suspense fallback={<p className="text-muted-foreground">{t('common.loading')}</p>}>
              <Terminal />
            </Suspense>
          ) : file ? (
            <FileView key={file} path={file} />
          ) : (
            <FolderView path={folder} />
          )}
        </>
      )}
    </Page>
  );
}

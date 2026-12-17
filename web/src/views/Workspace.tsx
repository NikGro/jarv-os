import { SquareTerminal } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Page, PageHeader } from '@/components/page';
import { Section } from '@/components/section';
import { TabLinks } from '@/components/tab-links';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { routeHref } from '@/router';
import { FileView, FolderView } from '@/workspace/Files';
import { parseWorkspaceParam } from '@/workspace/paths';

// xterm.js lädt erst, wenn jemand das Terminal öffnet.
const Terminal = lazy(() => import('@/workspace/Terminal'));

/** Der Arbeitsplatz des Agenten: seine Dateien und ein Terminal. */
export function Workspace({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const { tab, folder, file } = parseWorkspaceParam(param);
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
            ]}
          />
          {tab === 'terminal' ? (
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

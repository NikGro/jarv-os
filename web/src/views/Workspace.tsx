import { lazy, Suspense } from 'react';
import { Card } from '../components.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useRemote } from '../jarv.js';
import { routeHref } from '../router.js';
import { FileView, FolderView } from '../workspace/Files.js';
import { parseWorkspaceParam } from '../workspace/paths.js';

// xterm.js lädt erst, wenn jemand das Terminal öffnet.
const Terminal = lazy(() => import('../workspace/Terminal.js'));

/** Der Arbeitsplatz des Agenten: seine Dateien und ein Terminal. */
export function Workspace({ param, creatureName }: { param: string | null; creatureName: string }) {
  const { t } = useI18n();
  const { tab, folder, file } = parseWorkspaceParam(param);
  const status = useRemote('workspace.status', {}, null);
  const state = status.data?.state;

  return (
    <div className="page wide workspace">
      <header className="view-header">
        <h1>{t('workspace.title')}</h1>
      </header>
      <p className="muted page-intro">{t('workspace.hint', { name: creatureName })}</p>
      {state === 'missing' || state === 'offline' ? (
        <Card className="workspace-unavailable">
          <div className="card-header">
            <Icon name="terminal" />
            <h2>{t(`workspace.${state}.title`)}</h2>
            {state === 'offline' && (
              <button type="button" className="button secondary" onClick={status.reload}>
                {t('workspace.offline.retry')}
              </button>
            )}
          </div>
          <p className="muted">{t(`workspace.${state}.text`)}</p>
        </Card>
      ) : (
        <>
          <nav className="tabs" aria-label={t('workspace.title')}>
            <a
              href={routeHref('workspace', 'files')}
              aria-current={tab === 'files' ? 'page' : undefined}
            >
              {t('workspace.tab.files')}
            </a>
            <a
              href={routeHref('workspace', 'terminal')}
              aria-current={tab === 'terminal' ? 'page' : undefined}
            >
              {t('workspace.tab.terminal')}
            </a>
          </nav>
          {tab === 'terminal' ? (
            <Suspense fallback={<p className="muted">{t('common.loading')}</p>}>
              <Terminal />
            </Suspense>
          ) : file ? (
            <FileView key={file} path={file} />
          ) : (
            <FolderView path={folder} />
          )}
        </>
      )}
    </div>
  );
}

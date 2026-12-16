import type { WorkspaceEntry } from '@jarvos/schema';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton, ErrorNote, IconButton } from '../components.js';
import { formatDateTime } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useRemote } from '../jarv.js';
import { navigate, routeHref } from '../router.js';
import { useAction } from '../useAction.js';
import { formatSize, joinPath, parentOf } from './paths.js';

const folderHref = (path: string) => routeHref('workspace', path ? `files/${path}` : 'files');
const fileHref = (path: string) => routeHref('workspace', `file/${path}`);

function Breadcrumbs({ path }: { path: string }) {
  const { t } = useI18n();
  const parts = path ? path.split('/') : [];
  return (
    <nav className="breadcrumbs" aria-label={t('workspace.files.location')}>
      <a href={folderHref('')}>~</a>
      {parts.map((name, index) => {
        const target = parts.slice(0, index + 1).join('/');
        return (
          <span key={target}>
            <span aria-hidden="true">/</span>
            <a href={folderHref(target)}>{name}</a>
          </span>
        );
      })}
    </nav>
  );
}

function NewEntryForm({
  folder,
  type,
  onDone,
}: {
  folder: string;
  type: 'file' | 'folder';
  onDone: () => void;
}) {
  const { t } = useI18n();
  const { attempt, error, client } = useAction();
  const [name, setName] = useState('');

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const path = joinPath(folder, name);
    if (!name.trim()) return;
    const ok = await attempt(() =>
      type === 'file'
        ? client.request('workspace.write', { path, content: '' })
        : client.request('workspace.mkdir', { path }),
    );
    if (ok === undefined) return;
    onDone();
    if (type === 'file') navigate('workspace', `file/${path}`);
  };

  const label = t(type === 'file' ? 'workspace.files.new_file' : 'workspace.files.new_folder');
  return (
    <form className="new-file" onSubmit={(e) => void submit(e)}>
      <input
        autoFocus
        value={name}
        placeholder={label}
        aria-label={label}
        onChange={(e) => {
          setName(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone();
        }}
      />
      <button type="submit" className="button primary" disabled={!name.trim()}>
        {t('common.create')}
      </button>
      <ErrorNote error={error} />
    </form>
  );
}

function EntryRow({ entry }: { entry: WorkspaceEntry }) {
  const { t, locale } = useI18n();
  const { attempt, error, client } = useAction();
  const folder = entry.type === 'folder';
  return (
    <li className="workspace-entry">
      <a href={folder ? folderHref(entry.path) : fileHref(entry.path)}>
        <Icon name={folder ? 'folder' : 'file'} size={18} />
        <span className="workspace-entry-name">{entry.name}</span>
        <span className="muted workspace-entry-meta">
          {folder ? '' : formatSize(entry.size, locale)}
        </span>
        <span className="muted workspace-entry-meta wide-only">
          {formatDateTime(entry.modifiedAt, locale)}
        </span>
      </a>
      <ConfirmButton
        label={t(folder ? 'workspace.files.delete_folder' : 'workspace.files.delete_file')}
        onConfirm={() =>
          void attempt(() => client.request('workspace.delete', { path: entry.path }))
        }
      />
      <ErrorNote error={error} />
    </li>
  );
}

/** Ein Ordner im Zuhause des Arbeitsplatzes. */
export function FolderView({ path }: { path: string }) {
  const { t } = useI18n();
  const entries = useRemote('workspace.list', { path }, 'workspace');
  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);

  return (
    <section className="workspace-files">
      <header className="file-header">
        <Breadcrumbs path={path} />
        <IconButton
          icon="file"
          label={t('workspace.files.new_file')}
          pressed={creating === 'file'}
          onClick={() => {
            setCreating(creating === 'file' ? null : 'file');
          }}
        />
        <IconButton
          icon="folder"
          label={t('workspace.files.new_folder')}
          pressed={creating === 'folder'}
          onClick={() => {
            setCreating(creating === 'folder' ? null : 'folder');
          }}
        />
        <IconButton icon="retry" label={t('workspace.files.reload')} onClick={entries.reload} />
      </header>
      {creating && (
        <NewEntryForm
          key={creating}
          folder={path}
          type={creating}
          onDone={() => {
            setCreating(null);
          }}
        />
      )}
      {entries.error ? (
        <p className="muted empty-state">{entries.error}</p>
      ) : entries.data === undefined ? (
        <p className="muted">{t('common.loading')}</p>
      ) : entries.data.length === 0 ? (
        <p className="muted empty-state">{t('workspace.files.empty')}</p>
      ) : (
        <ul className="workspace-entries">
          {path && (
            <li className="workspace-entry">
              <a href={folderHref(parentOf(path))}>
                <Icon name="back" size={18} />
                <span className="workspace-entry-name">..</span>
              </a>
            </li>
          )}
          {entries.data.map((entry) => (
            <EntryRow key={entry.path} entry={entry} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Eine Datei: Textdateien lassen sich ansehen und bearbeiten. */
export function FileView({ path }: { path: string }) {
  const { t, locale } = useI18n();
  const file = useRemote('workspace.read', { path }, 'workspace');
  const { attempt, error, client } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const content = file.data?.content ?? null;
  const editing = draft !== null;
  const dirty = editing && draft !== content;

  const save = async () => {
    if (draft === null) return;
    const ok = await attempt(() => client.request('workspace.write', { path, content: draft }));
    if (ok !== undefined) setDraft(null);
  };

  return (
    <article className="file-view workspace-files">
      <header className="file-header">
        <IconButton
          icon="back"
          label={t('common.back')}
          onClick={() => {
            navigate('workspace', parentOf(path) ? `files/${parentOf(path)}` : 'files');
          }}
        />
        <h2 title={path}>{path}</h2>
        {editing ? (
          <>
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setDraft(null);
              }}
            >
              {t('common.discard')}
            </button>
            <button
              type="button"
              className="button primary"
              disabled={!dirty}
              onClick={() => void save()}
            >
              {t('common.save')}
            </button>
          </>
        ) : (
          <>
            <IconButton
              icon="edit"
              label={t('common.edit')}
              disabled={content === null}
              onClick={() => {
                setDraft(content ?? '');
              }}
            />
            <ConfirmButton
              label={t('workspace.files.delete_file')}
              onConfirm={() =>
                void attempt(() => client.request('workspace.delete', { path })).then((ok) => {
                  if (ok !== undefined) navigate('workspace', `files/${parentOf(path)}`);
                })
              }
            />
          </>
        )}
      </header>
      {file.error ? (
        <p className="muted empty-state">{file.error}</p>
      ) : file.data === undefined ? (
        <p className="muted">{t('common.loading')}</p>
      ) : editing ? (
        <textarea
          className="file-editor"
          value={draft}
          aria-label={path}
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void save();
            }
          }}
        />
      ) : content === null ? (
        <p className="muted empty-state">
          {t(file.data.binary ? 'workspace.files.binary' : 'workspace.files.too_large', {
            size: formatSize(file.data.size, locale),
          })}
        </p>
      ) : (
        <pre className="file-content">{content}</pre>
      )}
      <ErrorNote error={error} />
    </article>
  );
}

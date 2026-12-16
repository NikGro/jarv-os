import type { NotebookEntry } from '@jarvos/schema';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton, ErrorNote, IconButton } from '../components.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useRemote } from '../jarv.js';
import { Markdown } from '../markdown.js';
import { navigate, routeHref } from '../router.js';
import { useAction } from '../useAction.js';

interface Folder {
  name: string;
  path: string;
  folders: Folder[];
  files: NotebookEntry[];
}

/** Baut aus der flachen Liste einen Baum. */
export function buildTree(entries: readonly NotebookEntry[]): Folder {
  const root: Folder = { name: '', path: '', folders: [], files: [] };
  const folderAt = (path: string): Folder => {
    if (!path) return root;
    const parts = path.split('/');
    let current = root;
    parts.forEach((name, index) => {
      let next = current.folders.find((f) => f.name === name);
      if (!next) {
        next = { name, path: parts.slice(0, index + 1).join('/'), folders: [], files: [] };
        current.folders.push(next);
      }
      current = next;
    });
    return current;
  };
  for (const entry of entries) {
    if (entry.type === 'folder') folderAt(entry.path);
    else folderAt(entry.path.split('/').slice(0, -1).join('/')).files.push(entry);
  }
  return root;
}

const fileHref = (path: string) => routeHref('memory', `notebook/${path}`);
const fileName = (path: string) => path.split('/').at(-1) ?? path;

function Tree({ folder, selected }: { folder: Folder; selected: string | null }) {
  return (
    <ul className="tree">
      {folder.folders.map((child) => (
        <li key={child.path}>
          <details open>
            <summary>
              <Icon name="folder" size={16} />
              {child.name}
            </summary>
            <Tree folder={child} selected={selected} />
          </details>
        </li>
      ))}
      {folder.files.map((file) => (
        <li key={file.path}>
          <a href={fileHref(file.path)} aria-current={file.path === selected ? 'page' : undefined}>
            <Icon name="file" size={16} />
            {fileName(file.path)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function FileView({ path }: { path: string }) {
  const { t } = useI18n();
  const remote = useRemote('notebook.read', { path }, 'notebook');
  const { attempt, error, client } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;
  const dirty = editing && draft !== remote.data;

  const save = async () => {
    if (draft === null) return;
    const ok = await attempt(() => client.request('notebook.write', { path, content: draft }));
    if (ok !== undefined) setDraft(null);
  };

  return (
    <article className="file-view">
      <header className="file-header">
        <IconButton
          icon="back"
          label={t('common.back')}
          className="mobile-only"
          onClick={() => {
            navigate('memory', 'notebook');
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
              disabled={remote.data === undefined}
              onClick={() => {
                setDraft(remote.data ?? '');
              }}
            />
            <ConfirmButton
              label={t('memory.notebook.delete')}
              onConfirm={() =>
                void attempt(() => client.request('notebook.delete', { path })).then(() => {
                  navigate('memory', 'notebook');
                })
              }
            />
          </>
        )}
      </header>
      {remote.error ? (
        <p className="muted empty-state">{t('memory.notebook.missing')}</p>
      ) : editing ? (
        <textarea
          className="file-editor"
          value={draft}
          aria-label={path}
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
      ) : remote.data === undefined ? (
        <p className="muted">{t('common.loading')}</p>
      ) : (
        <Markdown text={remote.data} />
      )}
      <ErrorNote error={error} />
    </article>
  );
}

function NewFileForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const { attempt, error, client } = useAction();
  const [path, setPath] = useState('');

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = path.trim().replace(/^\/+/, '');
    if (!clean) return;
    const full = clean.endsWith('.md') ? clean : `${clean}.md`;
    const title = fileName(full).replace(/\.md$/, '');
    const ok = await attempt(() =>
      client.request('notebook.write', { path: full, content: `# ${title}\n` }),
    );
    if (ok === undefined) return;
    onDone();
    navigate('memory', `notebook/${full}`);
  };

  return (
    <form className="new-file" onSubmit={(e) => void submit(e)}>
      <input
        autoFocus
        value={path}
        placeholder={t('memory.notebook.new.placeholder')}
        aria-label={t('memory.notebook.new')}
        onChange={(e) => {
          setPath(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone();
        }}
      />
      <button type="submit" className="button primary" disabled={!path.trim()}>
        {t('common.create')}
      </button>
      <ErrorNote error={error} />
    </form>
  );
}

/** Das Notizbuch: Dateibaum, Suche, Vorschau und Editor. */
export function NotebookView({ path }: { path: string | null }) {
  const { t } = useI18n();
  const entries = useRemote('notebook.list', {}, 'notebook');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const search = useRemote('notebook.search', { query: query.trim() }, 'notebook');
  const tree = buildTree(entries.data ?? []);
  const empty = entries.data?.length === 0;

  return (
    <section className={`notebook${path ? ' has-file' : ''}`}>
      <div className="notebook-side">
        <div className="notebook-tools">
          <label className="search-field">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={query}
              placeholder={t('memory.notebook.search')}
              aria-label={t('memory.notebook.search')}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
          </label>
          <IconButton
            icon="plus"
            label={t('memory.notebook.new')}
            onClick={() => {
              setCreating(!creating);
            }}
          />
        </div>
        {creating && (
          <NewFileForm
            onDone={() => {
              setCreating(false);
            }}
          />
        )}
        {query.trim() ? (
          <ul className="search-results">
            {(search.data ?? []).map((match) => (
              <li key={`${match.path}:${String(match.line)}`}>
                <a href={fileHref(match.path)}>
                  <strong>{match.path}</strong>
                  <span className="muted">{match.text}</span>
                </a>
              </li>
            ))}
            {search.data?.length === 0 && <li className="muted">{t('common.no_results')}</li>}
          </ul>
        ) : empty ? (
          <p className="muted empty-state">{t('memory.notebook.empty')}</p>
        ) : (
          <Tree folder={tree} selected={path} />
        )}
        <ErrorNote error={entries.error} />
      </div>
      <div className="notebook-main">
        {path ? (
          <FileView key={path} path={path} />
        ) : (
          <p className="muted empty-state">{t('memory.notebook.pick')}</p>
        )}
      </div>
    </section>
  );
}

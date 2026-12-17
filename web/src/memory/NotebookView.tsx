import type { NotebookEntry } from '@jarvos/schema';
import {
  ArrowLeft,
  ChevronRight,
  FileText,
  Folder as FolderIcon,
  Pencil,
  Plus,
} from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useRemote } from '@/jarv';
import { Markdown } from '@/markdown';
import { navigate, routeHref } from '@/router';
import { useAction } from '@/useAction';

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

const treeItem =
  'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50';

function Tree({ folder, selected }: { folder: Folder; selected: string | null }) {
  return (
    <ul className="grid gap-0.5">
      {folder.folders.map((child) => (
        <li key={child.path}>
          <details open className="group/folder">
            <summary
              className={cn(
                treeItem,
                'cursor-pointer list-none [&::-webkit-details-marker]:hidden',
              )}
            >
              <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-open/folder:rotate-90" />
              <FolderIcon className="size-4 text-primary" />
              {child.name}
            </summary>
            <div className="ml-3.5 border-l pl-1.5">
              <Tree folder={child} selected={selected} />
            </div>
          </details>
        </li>
      ))}
      {folder.files.map((file) => (
        <li key={file.path}>
          <a
            href={fileHref(file.path)}
            aria-current={file.path === selected ? 'page' : undefined}
            className={cn(
              treeItem,
              'aria-[current=page]:bg-accent aria-[current=page]:text-primary',
            )}
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{fileName(file.path)}</span>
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
    <Card className="gap-0 overflow-hidden p-0">
      <header className="flex min-h-12 items-center gap-1 border-b px-3 py-1.5">
        <IconButton
          icon={ArrowLeft}
          label={t('common.back')}
          className="md:hidden"
          onClick={() => {
            navigate('memory', 'notebook');
          }}
        />
        <h2 className="min-w-0 flex-1 truncate px-1 font-mono text-sm" title={path}>
          {path}
        </h2>
        {editing ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(null);
              }}
            >
              {t('common.discard')}
            </Button>
            <Button size="sm" disabled={!dirty} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </>
        ) : (
          <>
            <IconButton
              icon={Pencil}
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
        <EmptyState>{t('memory.notebook.missing')}</EmptyState>
      ) : editing ? (
        <textarea
          className="min-h-[60dvh] w-full resize-y bg-transparent p-4 font-mono text-sm leading-relaxed outline-none"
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
        <p className="p-4 text-muted-foreground">{t('common.loading')}</p>
      ) : (
        <div className="p-5">
          <Markdown text={remote.data} />
        </div>
      )}
      <ErrorNote error={error} className="px-4 pb-3" />
    </Card>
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
    <form className="grid gap-1" onSubmit={(e) => void submit(e)}>
      <div className="flex gap-2">
        <Input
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
        <Button type="submit" disabled={!path.trim()}>
          {t('common.create')}
        </Button>
      </div>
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
    <section className="grid items-start gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
      <div className={cn('grid gap-3', path && 'max-md:hidden')}>
        <div className="flex items-center gap-2">
          <SearchInput
            value={query}
            placeholder={t('memory.notebook.search')}
            aria-label={t('memory.notebook.search')}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
          <IconButton
            icon={Plus}
            variant="secondary"
            label={t('memory.notebook.new')}
            aria-pressed={creating}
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
          <ul className="grid gap-0.5">
            {(search.data ?? []).map((match) => (
              <li key={`${match.path}:${String(match.line)}`}>
                <a
                  href={fileHref(match.path)}
                  className="grid gap-0.5 rounded-lg px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <strong className="truncate font-medium">{match.path}</strong>
                  <span className="truncate text-muted-foreground">{match.text}</span>
                </a>
              </li>
            ))}
            {search.data?.length === 0 && (
              <li className="px-2 text-sm text-muted-foreground">{t('common.no_results')}</li>
            )}
          </ul>
        ) : empty ? (
          <EmptyState>{t('memory.notebook.empty')}</EmptyState>
        ) : (
          <Tree folder={tree} selected={path} />
        )}
        <ErrorNote error={entries.error} />
      </div>
      <div className={cn(!path && 'max-md:hidden')}>
        {path ? (
          <FileView key={path} path={path} />
        ) : (
          <EmptyState className="rounded-2xl border border-dashed">
            {t('memory.notebook.pick')}
          </EmptyState>
        )}
      </div>
    </section>
  );
}

import type { WorkspaceEntry } from '@jarvos/schema';
import {
  ArrowLeft,
  CornerLeftUp,
  Download,
  FilePlus,
  Folder,
  FolderPlus,
  Pencil,
  RotateCw,
} from 'lucide-react';
import { createElement, useState, type ReactNode, type SubmitEvent } from 'react';
import { useAdvancedMode } from '@/settings';
import { ConfirmButton } from '@/components/confirm-button';
import { EmptyState } from '@/components/page';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useTextDraft } from '@/useTextDraft';
import { useRemote } from '@/jarv';
import { cn } from '@/lib/utils';
import { navigate, routeHref } from '@/router';
import { useAction } from '@/useAction';
import { fileIcon } from '@/workspace/file-kind';
import { downloadHref, formatSize, joinPath, parentOf } from '@/workspace/paths';

const folderHref = (path: string) => routeHref('workspace', path ? `files/${path}` : 'files');
const fileHref = (path: string) => routeHref('workspace', `file/${path}`);

/** Kopfzeile über Ordner und Datei: Ort links, Knöpfe rechts. */
function FileHeader({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-12 items-center gap-1 border-b px-3 py-1.5">{children}</header>
  );
}

function Breadcrumbs({ path }: { path: string }) {
  const { t } = useI18n();
  const parts = path ? path.split('/') : [];
  const link = 'rounded-md px-1 hover:bg-accent hover:text-foreground';
  return (
    <nav
      className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto font-mono text-sm whitespace-nowrap text-muted-foreground"
      aria-label={t('workspace.files.location')}
    >
      <a href={folderHref('')} className={link}>
        ~
      </a>
      {parts.map((name, index) => {
        const target = parts.slice(0, index + 1).join('/');
        return (
          <span key={target} className="flex items-center gap-0.5">
            <span aria-hidden="true">/</span>
            <a
              href={folderHref(target)}
              className={cn(link, index === parts.length - 1 && 'text-foreground')}
            >
              {name}
            </a>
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
    <form className="grid gap-1 border-b bg-secondary px-3 py-2.5" onSubmit={(e) => void submit(e)}>
      <div className="flex gap-2">
        <Input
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
        <Button type="submit" disabled={!name.trim()}>
          {t('common.create')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

const rowLink =
  'flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50';

function EntryRow({ entry, editable }: { entry: WorkspaceEntry; editable: boolean }) {
  const { t, locale } = useI18n();
  const { attempt, error, client } = useAction();
  const folder = entry.type === 'folder';
  return (
    <li className="group">
      <div className="flex items-center gap-1">
        <a href={folder ? folderHref(entry.path) : fileHref(entry.path)} className={rowLink}>
          {createElement(folder ? Folder : fileIcon(entry.name), {
            className: cn('size-4.5 shrink-0', folder ? 'text-primary' : 'text-muted-foreground'),
          })}
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {folder ? '' : formatSize(entry.size, locale)}
          </span>
          <span className="hidden w-36 text-right text-xs text-muted-foreground tabular-nums sm:block">
            {formatDateTime(entry.modifiedAt, locale)}
          </span>
        </a>
        {editable && (
          <ConfirmButton
            className="md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
            label={t(folder ? 'workspace.files.delete_folder' : 'workspace.files.delete_file')}
            onConfirm={() =>
              void attempt(() => client.request('workspace.delete', { path: entry.path }))
            }
          />
        )}
      </div>
      <ErrorNote error={error} className="px-2" />
    </li>
  );
}

/** Ein Ordner im Zuhause des Arbeitsplatzes; anlegen und löschen im erweiterten Modus. */
export function FolderView({ path }: { path: string }) {
  const { t } = useI18n();
  const editable = useAdvancedMode();
  const entries = useRemote('workspace.list', { path }, 'workspace');
  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);
  const toggle = (type: 'file' | 'folder') => {
    setCreating(creating === type ? null : type);
  };

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <FileHeader>
        <Breadcrumbs path={path} />
        {editable && (
          <>
            <IconButton
              icon={FilePlus}
              label={t('workspace.files.new_file')}
              aria-pressed={creating === 'file'}
              onClick={() => {
                toggle('file');
              }}
            />
            <IconButton
              icon={FolderPlus}
              label={t('workspace.files.new_folder')}
              aria-pressed={creating === 'folder'}
              onClick={() => {
                toggle('folder');
              }}
            />
          </>
        )}
        <IconButton icon={RotateCw} label={t('workspace.files.reload')} onClick={entries.reload} />
      </FileHeader>
      {editable && creating && (
        <NewEntryForm
          key={creating}
          folder={path}
          type={creating}
          onDone={() => {
            setCreating(null);
          }}
        />
      )}
      <div className="p-2">
        {entries.error ? (
          <EmptyState>{entries.error}</EmptyState>
        ) : entries.data === undefined ? (
          <p className="p-2 text-muted-foreground">{t('common.loading')}</p>
        ) : entries.data.length === 0 ? (
          <EmptyState>{t('workspace.files.empty')}</EmptyState>
        ) : (
          <ul className="grid">
            {path && (
              <li>
                <a href={folderHref(parentOf(path))} className={rowLink}>
                  <CornerLeftUp className="size-4.5 text-muted-foreground" />
                  <span>..</span>
                </a>
              </li>
            )}
            {entries.data.map((entry) => (
              <EntryRow key={entry.path} entry={entry} editable={editable} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

/** Eine Datei: Textdateien lassen sich ansehen, im erweiterten Modus auch bearbeiten. */
export function FileView({ path }: { path: string }) {
  const { t, locale } = useI18n();
  const editable = useAdvancedMode();
  const file = useRemote('workspace.read', { path }, 'workspace');
  const { attempt, error, client } = useAction();

  const content = file.data?.content ?? null;
  const { draft, setDraft, saving, save } = useTextDraft(content ?? '', (value, expected) =>
    attempt(() => client.request('workspace.write', { path, content: value, expected })),
  );
  const editing = draft !== null;
  const dirty = editing && draft !== content;

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <FileHeader>
        <IconButton
          icon={ArrowLeft}
          label={t('common.back')}
          onClick={() => {
            navigate('workspace', parentOf(path) ? `files/${parentOf(path)}` : 'files');
          }}
        />
        <h2 className="min-w-0 flex-1 truncate font-mono text-sm" title={path}>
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
            <Button size="sm" disabled={!dirty || saving} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full text-muted-foreground"
              asChild
            >
              <a
                href={downloadHref(path)}
                download
                aria-label={t('workspace.files.download')}
                title={t('workspace.files.download')}
              >
                <Download />
              </a>
            </Button>
            {editable && (
              <>
                <IconButton
                  icon={Pencil}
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
          </>
        )}
      </FileHeader>
      {file.error ? (
        <EmptyState>{file.error}</EmptyState>
      ) : file.data === undefined ? (
        <p className="p-4 text-muted-foreground">{t('common.loading')}</p>
      ) : editing ? (
        <textarea
          className="min-h-[60dvh] w-full resize-y bg-transparent p-4 font-mono text-sm leading-relaxed outline-none"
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
        <EmptyState>
          {t(file.data.binary ? 'workspace.files.binary' : 'workspace.files.too_large', {
            size: formatSize(file.data.size, locale),
          })}
        </EmptyState>
      ) : (
        <pre className="max-h-[70dvh] overflow-auto p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap">
          {content}
        </pre>
      )}
      <ErrorNote error={error} className="px-4 pb-3" />
    </Card>
  );
}

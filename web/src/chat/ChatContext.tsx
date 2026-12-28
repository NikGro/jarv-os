import { ChatUpload, FILE_UPLOAD_PATH, MOVE_FILE_LIMIT, type ChatContext } from '@jarvos/schema';
import type { Message } from '@jarvos/sdk';
import { Reply, Plus, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { ChatFile, ChatImage } from '@/widgets/FileCard';
import { Card, CardHeader, CardDescription, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { IconButton } from '@/components/icon-button';
import { ErrorNote } from '@/components/error-note';
import { useI18n } from '@/i18n';
import { downloadHref, formatSize } from '@/workspace/paths';

const empty: ChatContext = {};
export function useChatContext(id: string | undefined) {
  const key = id ?? '';
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Map<string, ChatContext>>(() => new Map());
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const current = drafts.get(key) ?? empty;
  const update = useCallback(
    (change: (old: ChatContext) => ChatContext) => {
      setDrafts((all) => {
        const next = new Map(all);
        const value = change(next.get(key) ?? empty);
        if (value.quote || value.files?.length) next.set(key, value);
        else next.delete(key);
        return next;
      });
    },
    [key],
  );
  const reply = useCallback(
    (message: Message, pick = false) => {
      const { role, text } = message.data;
      if (role === 'event') return;
      update((old) => ({ ...old, quote: { role, text: text.slice(0, 600), id: message.id } }));
      if (pick) input.current?.click();
      else area.current?.focus();
    },
    [update],
  );
  async function upload(selected: File[]) {
    if (uploading || !selected.length) return;
    setError(null);
    if (
      (current.files?.length ?? 0) + selected.length > 5 ||
      selected.some((f) => !f.size || f.size > MOVE_FILE_LIMIT)
    ) {
      setError(t('chat.fileLimit'));
      return;
    }
    setUploading(true);
    try {
      const batch: ChatUpload[] = [];
      for (const file of selected) {
        const res = await fetch(FILE_UPLOAD_PATH + '?name=' + encodeURIComponent(file.name), {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: file,
        });
        if (!res.ok) throw new Error();
        batch.push(ChatUpload.parse(await res.json()));
      }
      update((old) => ({ ...old, files: [...(old.files ?? []), ...batch] }));
      return true;
    } catch {
      setError(t('chat.fileFailed'));
    } finally {
      setUploading(false);
    }
  }
  return {
    draft: current,
    update,
    uploading,
    upload,
    error,
    bindPicker: useCallback((el: HTMLInputElement | null) => {
      input.current = el;
    }, []),
    bindArea: useCallback((el: HTMLTextAreaElement | null) => {
      area.current = el;
    }, []),
    pick: () => {
      input.current?.click();
    },
    reply,
    clear: () => {
      update((old) => (old === current ? empty : old));
    },
  };
}

export function ContextPreview({
  context,
  creatureName,
  remove,
}: {
  context: ChatContext;
  creatureName: string;
  remove?: (path?: string) => void;
}) {
  const { t, locale } = useI18n();
  return (
    <div
      className={
        remove ? 'mb-1 grid min-w-0 gap-1' : 'grid w-full min-w-0 max-w-[min(85%,448px)] gap-2'
      }
    >
      {context.quote && (
        <Card
          className={cn(
            'flex-row items-center gap-2.5 px-3 py-2',
            remove && 'mx-1 rounded-none border-0 border-b bg-transparent px-2',
          )}
        >
          <Reply className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <CardHeader className="min-w-0 flex-1 gap-0.5">
            <CardTitle className="truncate text-xs font-medium">
              {context.quote.role === 'user'
                ? t('chat.replySelf')
                : t('chat.replyTo', { name: creatureName })}
            </CardTitle>
            <CardDescription
              className={remove ? 'truncate' : 'line-clamp-2 [overflow-wrap:anywhere]'}
            >
              {context.quote.text || t('chat.reply')}
            </CardDescription>
          </CardHeader>
          {remove && (
            <IconButton
              icon={X}
              size="icon-sm"
              label={t('chat.removeContext')}
              onClick={() => {
                remove();
              }}
            />
          )}
        </Card>
      )}
      {context.files?.length ? (
        <div className={remove ? 'grid max-h-32 gap-1 overflow-y-auto' : 'grid gap-2'}>
          {context.files.map((file) =>
            remove ? (
              <Card
                key={file.path}
                className="mx-1 flex-row items-center gap-2 rounded-lg border-0 p-2"
              >
                <ChatImage file={file} compact />
                <a
                  className="min-w-0 flex-1 truncate text-sm hover:underline"
                  href={downloadHref(file.path)}
                  download={file.name}
                >
                  {file.name}
                </a>
                <span className="text-xs text-muted-foreground">
                  {formatSize(file.size, locale)}
                </span>
                <IconButton
                  icon={X}
                  size="icon-sm"
                  label={t('chat.removeContext')}
                  onClick={() => {
                    remove(file.path);
                  }}
                />
              </Card>
            ) : (
              <ChatFile key={file.path} file={file} />
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
export function FilePicker({
  extras: { bindPicker, upload, uploading, pick },
  disabled,
}: {
  extras: ReturnType<typeof useChatContext>;
  disabled: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      <input
        type="file"
        multiple
        hidden
        ref={bindPicker}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          void upload(files);
        }}
      />
      <IconButton
        icon={Plus}
        size="icon-sm"
        className="mb-1"
        disabled={disabled || uploading}
        label={t('chat.addFile')}
        onClick={pick}
      />
    </>
  );
}
export function PendingContext({
  extras,
  creatureName,
}: {
  creatureName: string;
  extras: ReturnType<typeof useChatContext>;
}) {
  const { t } = useI18n();
  return (
    <>
      {extras.uploading && (
        <p role="status" className="text-xs text-muted-foreground">
          {t('chat.uploading')}
        </p>
      )}
      <ErrorNote error={extras.error} />
      {extras.draft.quote || extras.draft.files?.length ? (
        <ContextPreview
          creatureName={creatureName}
          context={extras.draft}
          remove={(path) => {
            extras.update((old) =>
              path
                ? { ...old, files: old.files?.filter((f) => f.path !== path) }
                : { files: old.files },
            );
          }}
        />
      ) : null}
    </>
  );
}

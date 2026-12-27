import { ChatUpload, FILE_UPLOAD_PATH, MOVE_FILE_LIMIT, type ChatContext } from '@jarvos/schema';
import type { Message } from '@jarvos/sdk';
import { FileUp, Plus, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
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
      for (const file of selected) {
        const res = await fetch(FILE_UPLOAD_PATH + '?name=' + encodeURIComponent(file.name), {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: file,
        });
        if (!res.ok) throw new Error();
        const uploaded = ChatUpload.parse(await res.json());
        update((old) => ({ ...old, files: [...(old.files ?? []), uploaded] }));
      }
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
  remove,
}: {
  context: ChatContext;
  remove?: (path?: string) => void;
}) {
  const { t, locale } = useI18n();
  return (
    <div className="grid w-full min-w-0 max-w-md gap-1">
      {context.quote && (
        <div className="flex items-center gap-2 rounded-xl border-l-2 border-primary bg-muted px-3 py-1.5 text-sm">
          <span className="line-clamp-2 min-w-0 flex-1 text-muted-foreground [overflow-wrap:anywhere]">
            {context.quote.text || t('chat.reply')}
          </span>
          {remove && (
            <IconButton
              size="icon-sm"
              icon={X}
              label={t('chat.removeContext')}
              onClick={() => {
                remove();
              }}
            />
          )}
        </div>
      )}
      {context.files?.map((file) => (
        <div
          key={file.path}
          className="flex min-w-0 items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm"
        >
          <FileUp className="size-4 shrink-0 text-primary" />
          <a
            className="min-w-0 flex-1 truncate hover:underline"
            href={downloadHref(file.path)}
            download={file.name}
          >
            {file.name}
          </a>
          <span className="text-xs text-muted-foreground">{formatSize(file.size, locale)}</span>
          {remove && (
            <IconButton
              size="icon-sm"
              icon={X}
              label={t('chat.removeContext')}
              onClick={() => {
                remove(file.path);
              }}
            />
          )}
        </div>
      ))}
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
export function PendingContext({ extras }: { extras: ReturnType<typeof useChatContext> }) {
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

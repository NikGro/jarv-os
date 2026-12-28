import { useEffect, useRef, useState } from 'react';
import { Share, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';

export function SharedDraft({
  disabled,
  append,
  upload,
}: {
  disabled: boolean;
  append: (s: string) => void;
  upload: (files: File[]) => Promise<boolean | undefined>;
}) {
  const { t } = useI18n();
  const bridge = window.webkit?.messageHandlers?.jarv;
  const [id, setId] = useState<string>();
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const mounted = () => active.current;
  useEffect(() => {
    active.current = true;
    const refresh = () => {
      if (document.hidden || !bridge || working) return;
      void bridge
        .postMessage({ type: 'sharePending' })
        .then((value) => {
          if (active.current) setId(typeof value === 'string' ? value : undefined);
        })
        .catch(() => undefined);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      active.current = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [bridge, working]);
  if (!id || !bridge) return null;
  async function handle(key: string, take: boolean) {
    if (!bridge || working) return;
    setWorking(true);
    setFailed(false);
    try {
      if (take) {
        const draft = (await bridge.postMessage({ type: 'shareRead', id: key })) as {
          text: string;
          files: { name: string; data: string }[];
        };
        if (!mounted()) return;
        const files = draft.files.map(
          (f) => new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name),
        );
        if (files.length && !(await upload(files))) return;
        if (!mounted()) return;
        if (draft.text) append(draft.text);
      }
      await bridge.postMessage({ type: 'shareDone', id: key });
      setId(undefined);
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="flex items-center gap-1 px-2 pt-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={disabled || working}
        onClick={() => void handle(id, true)}
      >
        <Share />
        {t('chat.takeShare')}
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={t('chat.dropShare')}
        disabled={working}
        onClick={() => void handle(id, false)}
      >
        <X />
      </Button>
      {failed && <span role="alert">{t('chat.fileFailed')}</span>}
    </div>
  );
}

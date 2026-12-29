import type { ChatContext } from '@jarvos/schema';
import { FilePicker, PendingContext, type useChatContext } from './ChatContext';
import { ArrowUp, LoaderCircle, Mic, Square } from 'lucide-react';
import { useEffect, useCallback, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Button } from '@/components/ui/button';
import { followCaret } from '@/creature/gaze';
import { setTyping } from '@/creature/typing';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { SharedDraft } from './SharedDraft';
import { useDraft } from '@/chat/draft';
import { WaitingMessages } from '@/chat/WaitingMessages';
import { useSettings } from '@/settings';
import { dictationBlocker, useDictation } from '@/speech/useDictation';

/** Höchste Höhe des Eingabefelds, danach scrollt es. */
const MAX_HEIGHT = 220;

/**
 * Eingabe für den Chat: wächst mit dem Text, Enter sendet, Shift+Enter macht eine neue Zeile.
 * Solange der Agent antwortet, wird aus Senden ein Stopp-Knopf.
 */
export function Composer({
  creatureName,
  extras,
  beside,
  placeholder,
  busy,
  disabled,
  onSend,
  onStop,
  conversationId,
}: {
  creatureName: string;
  extras: ReturnType<typeof useChatContext>;
  beside?: ReactNode;
  placeholder: string;
  busy: boolean;
  disabled: boolean;
  onSend: (text: string, context?: ChatContext) => Promise<string | undefined>;
  onStop: () => void;
  /** Beim Wechsel bekommt das Feld den Fokus; der angefangene Text gilt je Gespräch. */
  conversationId: string | null;
}) {
  const { t, locale } = useI18n();
  const [sending, setSending] = useState(false);
  const [text, setText, acknowledge, append] = useDraft(conversationId);
  const area = useRef<HTMLTextAreaElement>(null);
  const { bindArea } = extras;
  const attach = useCallback(
    (el: HTMLTextAreaElement | null) => {
      area.current = el;
      bindArea(el);
    },
    [bindArea],
  );
  const hasFiles = Boolean(extras.draft.files?.length);
  const engine = useSettings()?.data.speech.engine ?? 'local';
  /** Was vor dem Diktat im Feld stand; das Erkannte kommt dahinter. */
  const before = useRef('');
  const dictation = useDictation(engine, locale, (spoken) => {
    setText([before.current, spoken].filter(Boolean).join(' '));
  });
  const [blocked, setBlocked] = useState(false);
  const listening = dictation.state === 'listening';

  useEffect(() => {
    const element = area.current;
    if (!element || CSS.supports('field-sizing', 'content')) return;
    element.style.height = 'auto';
    element.style.height = `${String(Math.min(element.scrollHeight, MAX_HEIGHT))}px`;
  }, [text, area]);

  const trackCaret = Boolean(beside);
  useEffect(() => {
    const element = area.current;
    if (!trackCaret || !element) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        followCaret(element);
      });
    };
    if (text) update();
    element.addEventListener('select', update);
    element.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('select', update);
      element.removeEventListener('scroll', update);
    };
  }, [trackCaret, text, area]);

  // Das Wesen hört zu, solange etwas im Feld steht oder diktiert wird.
  useEffect(() => {
    setTyping(text.trim().length > 0 || listening);
  }, [text, listening]);
  useEffect(
    () => () => {
      setTyping(false);
    },
    [],
  );

  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) area.current?.focus();
  }, [conversationId, area]);

  const send = () => {
    const value = text.trim() || (hasFiles ? t('chat.filesSent') : '');
    if (!value || disabled || sending || extras.uploading) return;
    dictation.cancel();
    setSending(true);
    void onSend(value, extras.draft.quote || hasFiles ? extras.draft : undefined)
      .then((id) => {
        if (id) {
          void window.webkit?.messageHandlers?.jarv
            ?.postMessage({ type: 'sent', name: creatureName })
            .catch(() => undefined);
          acknowledge();
          extras.clear();
        }
      })
      .finally(() => {
        setSending(false);
      });
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy && !text.trim() && !hasFiles) onStop();
    else send();
  };

  const toggleDictation = () => {
    if (dictation.state !== 'idle') {
      void dictation.stop();
      return;
    }
    if (dictationBlocker(engine)) {
      setBlocked(true);
      return;
    }
    before.current = text.trim();
    void dictation.start();
  };

  const blocker = blocked ? dictationBlocker(engine) : null;
  const showStop = busy && !text.trim() && !hasFiles;
  const dictateLabel = t(listening ? 'speech.dictate.stop' : 'speech.dictate');
  return (
    <>
      {conversationId && (
        <WaitingMessages
          blockContextEdit={Boolean(hasFiles || extras.uploading || extras.draft.quote)}
          conversationId={conversationId}
          onEdit={(waiting, context) => {
            if (context) extras.update(() => context);
            setText([waiting, text].filter(Boolean).join('\n\n'));
            area.current?.focus();
          }}
        />
      )}
      <div
        className={cn(
          'flex min-w-0 gap-2',
          extras.draft.quote || hasFiles ? 'items-end' : 'items-center',
        )}
      >
        {beside}
        <form
          data-composer=""
          className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] rounded-[26px] border bg-secondary p-1.5 shadow-lg shadow-black/10 transition-colors focus-within:border-primary"
          onSubmit={submit}
        >
          <SharedDraft
            key={conversationId}
            disabled={disabled || sending || extras.uploading || listening}
            append={append}
            upload={extras.upload}
          />
          <PendingContext creatureName={creatureName} extras={extras} />
          <div className="flex min-w-0 items-end gap-0.5">
            <FilePicker extras={extras} disabled={disabled || sending} />
            <textarea
              ref={attach}
              rows={1}
              value={text}
              placeholder={placeholder}
              aria-label={placeholder}
              className="max-h-[220px] min-h-10 min-w-0 flex-1 field-sizing-content resize-none bg-transparent px-1 py-2 text-base leading-6 outline-none placeholder:whitespace-nowrap placeholder:text-muted-foreground"
              onChange={(e) => {
                setText(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'rounded-full text-muted-foreground',
                listening && 'animate-pulse bg-primary/15 text-primary',
              )}
              aria-label={dictateLabel}
              aria-pressed={listening}
              title={dictateLabel}
              disabled={dictation.state === 'transcribing'}
              onClick={toggleDictation}
            >
              {dictation.state === 'transcribing' ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Mic />
              )}
            </Button>
            <Button
              type="submit"
              size="icon"
              variant={showStop ? 'secondary' : 'default'}
              className="grid size-10 shrink-0 place-items-center rounded-full p-0"
              aria-label={showStop ? t('chat.stop') : t('chat.send')}
              title={showStop ? t('chat.stop') : t('chat.send')}
              aria-busy={sending}
              disabled={
                sending ||
                (!showStop && (disabled || extras.uploading || (!text.trim() && !hasFiles)))
              }
            >
              {showStop ? <Square className="fill-current" /> : <ArrowUp />}
            </Button>
          </div>
        </form>
      </div>
      {blocker && (
        <p className="text-center text-[13px] text-muted-foreground">
          {t(`speech.blocked.${blocker}`)}
        </p>
      )}
      <ErrorNote error={dictation.error} className="text-center" />
    </>
  );
}

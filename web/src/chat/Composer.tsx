import { ArrowUp, LoaderCircle, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Button } from '@/components/ui/button';
import { followCaret } from '@/creature/gaze';
import { setTyping } from '@/creature/typing';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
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
  beside,
  placeholder,
  busy,
  disabled,
  onSend,
  onStop,
  conversationId,
}: {
  beside?: ReactNode;
  placeholder: string;
  busy: boolean;
  disabled: boolean;
  onSend: (text: string) => Promise<string | undefined>;
  onStop: () => void;
  /** Beim Wechsel bekommt das Feld den Fokus; der angefangene Text gilt je Gespräch. */
  conversationId: string | null;
}) {
  const { t, locale } = useI18n();
  const [sending, setSending] = useState(false);
  const [text, setText, acknowledge] = useDraft(conversationId);
  const area = useRef<HTMLTextAreaElement>(null);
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
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${String(Math.min(element.scrollHeight, MAX_HEIGHT))}px`;
  }, [text]);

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
  }, [trackCaret, text]);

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
  }, [conversationId]);

  const send = () => {
    const value = text.trim();
    if (!value || disabled || sending) return;
    dictation.cancel();
    setSending(true);
    void onSend(value)
      .then((id) => {
        if (id) acknowledge();
      })
      .finally(() => {
        setSending(false);
      });
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy && !text.trim()) onStop();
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
  const showStop = busy && !text.trim();
  const dictateLabel = t(listening ? 'speech.dictate.stop' : 'speech.dictate');
  return (
    <>
      {conversationId && (
        <WaitingMessages
          conversationId={conversationId}
          onEdit={(waiting) => {
            setText([waiting, text].filter(Boolean).join('\n\n'));
            area.current?.focus();
          }}
        />
      )}
      <div className="flex min-w-0 items-center gap-2">
        {beside}
        <form
          className="flex min-w-0 flex-1 items-end gap-2 rounded-3xl border bg-secondary p-1.5 pl-4 shadow-lg shadow-black/10 transition-colors focus-within:border-primary"
          onSubmit={submit}
        >
          <textarea
            ref={area}
            rows={1}
            value={text}
            placeholder={placeholder}
            aria-label={placeholder}
            className="max-h-[220px] min-w-0 flex-1 resize-none bg-transparent py-2.5 outline-none placeholder:text-muted-foreground"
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
            className="rounded-full"
            aria-label={showStop ? t('chat.stop') : t('chat.send')}
            title={showStop ? t('chat.stop') : t('chat.send')}
            aria-busy={sending}
            disabled={sending || (!showStop && (disabled || !text.trim()))}
          >
            {showStop ? <Square className="fill-current" /> : <ArrowUp />}
          </Button>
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

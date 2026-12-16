import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { setTyping } from '../creature/typing.js';
import { Icon } from '../icons.js';
import { useSettings } from '../settings.js';
import { dictationBlocker, useDictation } from '../speech/useDictation.js';

/** Höchste Höhe des Eingabefelds, danach scrollt es. */
const MAX_HEIGHT = 220;

/**
 * Eingabe für den Chat: wächst mit dem Text, Enter sendet, Shift+Enter macht eine neue Zeile.
 * Solange der Agent antwortet, wird aus Senden ein Stopp-Knopf.
 */
export function Composer({
  placeholder,
  busy,
  disabled,
  onSend,
  onStop,
  focusKey,
}: {
  placeholder: string;
  busy: boolean;
  disabled: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Wechselt der Wert, bekommt das Feld den Fokus (z. B. beim Gesprächswechsel). */
  focusKey: string | null;
}) {
  const { t, locale } = useI18n();
  const [text, setText] = useState('');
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
  }, [focusKey]);

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    dictation.cancel();
    onSend(value);
    setText('');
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
  return (
    <>
      <form className="composer" onSubmit={submit}>
        <textarea
          ref={area}
          rows={1}
          value={text}
          placeholder={placeholder}
          aria-label={placeholder}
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
        <button
          type="button"
          className={`round-button mic ${dictation.state}`}
          aria-label={t(listening ? 'speech.dictate.stop' : 'speech.dictate')}
          aria-pressed={listening}
          title={t(listening ? 'speech.dictate.stop' : 'speech.dictate')}
          disabled={dictation.state === 'transcribing'}
          onClick={toggleDictation}
        >
          {dictation.state === 'transcribing' ? (
            <span className="spinner" aria-hidden="true" />
          ) : (
            <Icon name="mic" />
          )}
        </button>
        <button
          type="submit"
          className={`round-button ${showStop ? 'stop' : 'accent'}`}
          aria-label={showStop ? t('chat.stop') : t('chat.send')}
          title={showStop ? t('chat.stop') : t('chat.send')}
          disabled={showStop ? false : disabled || !text.trim()}
        >
          <Icon name={showStop ? 'stop' : 'send'} />
        </button>
      </form>
      {blocker && <p className="muted composer-note">{t(`speech.blocked.${blocker}`)}</p>}
      <ErrorNote error={dictation.error} />
    </>
  );
}

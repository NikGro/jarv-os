import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { useI18n } from '../i18n.js';
import { setTyping } from '../creature/typing.js';
import { Icon } from '../icons.js';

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
  const { t } = useI18n();
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${String(Math.min(element.scrollHeight, MAX_HEIGHT))}px`;
  }, [text]);

  // Das Wesen hört zu, solange etwas im Feld steht.
  useEffect(() => {
    setTyping(text.trim().length > 0);
  }, [text]);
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
    onSend(value);
    setText('');
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy && !text.trim()) onStop();
    else send();
  };

  const showStop = busy && !text.trim();
  return (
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
        type="submit"
        className={`round-button ${showStop ? 'stop' : 'accent'}`}
        aria-label={showStop ? t('chat.stop') : t('chat.send')}
        title={showStop ? t('chat.stop') : t('chat.send')}
        disabled={showStop ? false : disabled || !text.trim()}
      >
        <Icon name={showStop ? 'stop' : 'send'} />
      </button>
    </form>
  );
}

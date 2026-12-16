import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { useI18n } from './i18n.js';
import { Icon, type IconName } from './icons.js';
import { useJarvState } from './jarv.js';

/** Eingabezeile mit Absenden-Knopf, leert sich nach dem Absenden. */
export function AddForm({
  placeholder,
  onSubmit,
  disabled = false,
}: {
  placeholder: string;
  onSubmit: (text: string) => Promise<unknown>;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    void onSubmit(value);
  };
  return (
    <form className="add-form" onSubmit={submit}>
      <input
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <button
        type="submit"
        className="round-button accent"
        aria-label={t('common.add')}
        title={t('common.add')}
        disabled={disabled || !text.trim()}
      >
        <Icon name="plus" />
      </button>
    </form>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function ErrorNote({ error }: { error: string | null }) {
  const { t } = useI18n();
  if (!error) return null;
  return (
    <p className="error" role="alert">
      {t('error.action', { message: error })}
    </p>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  className = '',
  disabled = false,
  pressed,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}

/** Löschen in zwei Schritten: Der erste Klick fragt nach, der zweite führt aus. */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  icon = 'trash',
  showLabel = false,
}: {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  icon?: IconName;
  showLabel?: boolean;
}) {
  const { t } = useI18n();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => {
      setArmed(false);
    }, 3000);
    return () => {
      clearTimeout(timer);
    };
  }, [armed]);
  const text = armed ? (confirmLabel ?? t('common.confirm_delete')) : label;
  return (
    <button
      type="button"
      className={`confirm-button${armed ? ' armed' : ''}${showLabel || armed ? ' labeled' : ''}`}
      aria-label={text}
      title={text}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      onBlur={() => {
        setArmed(false);
      }}
    >
      <Icon name={icon} size={18} />
      {(showLabel || armed) && <span>{text}</span>}
    </button>
  );
}

/** Text, der sich per Klick direkt bearbeiten lässt. Enter oder Verlassen speichert, Escape verwirft. */
export function InlineEdit({
  value,
  label,
  onSave,
  className = '',
  placeholder,
}: {
  value: string;
  label: string;
  onSave: (value: string) => void;
  className?: string;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  if (!editing) {
    return (
      <button
        type="button"
        className={`inline-edit ${className}`}
        title={label}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
      >
        {value || <span className="muted">{placeholder}</span>}
      </button>
    );
  }

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== value) onSave(next);
  };
  return (
    <input
      ref={input}
      className={`inline-edit-input ${className}`}
      value={draft}
      aria-label={label}
      onChange={(e) => {
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setEditing(false);
      }}
    />
  );
}

/** Ein-/Aus-Schalter. */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="switch" title={label}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
      />
      <span className="switch-track" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </label>
  );
}

/** Umschalter mit mehreren Optionen, z. B. Dunkel/Hell. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => {
            onChange(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Kopiert Text in die Zwischenablage und bestätigt kurz mit einem Häkchen. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 1500);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);
  return (
    <IconButton
      icon={copied ? 'check' : 'copy'}
      label={copied ? t('common.copied') : label}
      onClick={() => {
        void copyText(text).then(() => {
          setCopied(true);
        });
      }}
    />
  );
}

/**
 * Kopiert Text. Die Clipboard-API gibt es nur in sicheren Kontexten; im Heimnetz über http
 * hilft ein unsichtbares Textfeld.
 */
export async function copyText(text: string): Promise<void> {
  if (window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  // execCommand ist veraltet, aber der einzige Weg ohne sicheren Kontext.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  document.execCommand('copy');
  area.remove();
}

/** Punkt für die Verbindung zum Core; ohne Verbindung mit Hinweis. */
export function ConnectionBadge() {
  const { t } = useI18n();
  const { status } = useJarvState();
  const online = status === 'online';
  return (
    <span
      className="connection"
      role="status"
      title={t(online ? 'connection.online' : 'connection.offline')}
    >
      <span className={`dot ${status}`} />
      {!online && <span>{t('connection.offline')}</span>}
    </span>
  );
}

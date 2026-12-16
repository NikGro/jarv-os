import { useState, type ReactNode, type SubmitEvent } from 'react';
import { useI18n } from './i18n.js';

/** Eingabezeile mit Absenden-Knopf, leert sich nach dem Absenden. */
export function AddForm({
  placeholder,
  onSubmit,
}: {
  placeholder: string;
  onSubmit: (text: string) => Promise<unknown>;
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
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <button type="submit" className="button-accent" aria-label={t('tasks.add.submit')}>
        +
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

export function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ×
    </button>
  );
}

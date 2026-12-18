import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Text, der sich per Klick direkt bearbeiten lässt. Enter oder Verlassen speichert, Escape verwirft. */
export function InlineEdit({
  value,
  label,
  onSave,
  className,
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

  const shared = 'w-full min-w-0 rounded-lg px-1.5 py-0.5 -mx-1.5 text-left';
  if (!editing) {
    return (
      <button
        type="button"
        className={cn(shared, 'cursor-text truncate hover:bg-accent', className)}
        title={label}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
      >
        {value || <span className="text-muted-foreground">{placeholder}</span>}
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
      className={cn(
        shared,
        'bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
        className,
      )}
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

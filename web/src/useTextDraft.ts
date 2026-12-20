import { useState } from 'react';

/** Eine Bestätigung gilt nur für die abgeschickte Fassung. */
export function useTextDraft<T>(
  stored: string,
  write: (content: string, expected: string) => Promise<T | undefined>,
  normalize = (text: string) => text,
) {
  const [edit, setEdit] = useState<{ base: string; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const setDraft = (text: string | null) => {
    setEdit((old) => (text === null ? null : { base: old?.base ?? stored, text }));
  };
  const save = async () => {
    if (!edit || saving) return false;
    setSaving(true);
    try {
      if ((await write(edit.text, edit.base)) === undefined) return false;
      setEdit((current) =>
        current === edit
          ? null
          : current && current.base === edit.base
            ? { ...current, base: normalize(edit.text) }
            : current,
      );
      return true;
    } finally {
      setSaving(false);
    }
  };
  return { draft: edit?.text ?? null, setDraft, saving, save };
}

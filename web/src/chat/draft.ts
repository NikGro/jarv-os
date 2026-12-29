import { useEffect, useRef, useState } from 'react';

const PREFIX = 'jarvos.draft.';

/**
 * Der angefangene Text eines Gesprächs. Er liegt im Browser, damit er einen Tabwechsel,
 * ein Neuladen und den Wechsel zwischen Gesprächen übersteht; Senden leert ihn.
 */
export function useDraft(
  conversationId: string | null,
): [string, (text: string) => void, (sent?: string) => void, (text: string) => void] {
  const key = conversationId && PREFIX + conversationId;
  const [draft, setDraft] = useState(() => ({
    key,
    text: (key && localStorage.getItem(key)) ?? '',
  }));
  // Wechselt das Gespräch, gilt dessen Entwurf.
  const text = draft.key === key ? draft.text : ((key && localStorage.getItem(key)) ?? '');
  // Bündelt synchrone Speicherzugriffe, speichert aber sofort beim Wechseln oder Verlassen.
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => {
    const flush = () => {
      pending.current?.();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [key]);
  useEffect(() => {
    if (!key) return;
    const save = () => {
      if (pending.current !== save) return;
      pending.current = null;
      if (text) localStorage.setItem(key, text);
      else localStorage.removeItem(key);
    };
    pending.current = save;
    if (!text) {
      save();
      return;
    }
    const timer = setTimeout(save, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [key, text]);
  const acknowledge = (sent = text) => {
    if (key && localStorage.getItem(key) === sent) localStorage.removeItem(key);
    setDraft((current) =>
      current.key === key && current.text === sent ? { key, text: '' } : current,
    );
  };
  return [
    text,
    (next) => {
      setDraft({ key, text: next });
    },
    acknowledge,
    (added) => {
      setDraft((current) => {
        const before = current.key === key ? current.text : text;
        return { key, text: before ? before + '\n' + added : added };
      });
    },
  ];
}

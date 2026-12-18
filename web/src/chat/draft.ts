import { useEffect, useState } from 'react';

const PREFIX = 'jarvos.draft.';

/**
 * Der angefangene Text eines Gesprächs. Er liegt im Browser, damit er einen Tabwechsel,
 * ein Neuladen und den Wechsel zwischen Gesprächen übersteht; Senden leert ihn.
 */
export function useDraft(conversationId: string | null): [string, (text: string) => void] {
  const key = conversationId && PREFIX + conversationId;
  const [draft, setDraft] = useState({ key, text: (key && localStorage.getItem(key)) ?? '' });
  // Wechselt das Gespräch, gilt dessen Entwurf.
  const text = draft.key === key ? draft.text : ((key && localStorage.getItem(key)) ?? '');
  useEffect(() => {
    if (!key) return;
    if (text) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  }, [key, text]);
  return [
    text,
    (next) => {
      setDraft({ key, text: next });
    },
  ];
}

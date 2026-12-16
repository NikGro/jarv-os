import type { Pillar } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { ErrorNote } from '../components.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useRemote } from '../jarv.js';
import { useAction } from '../useAction.js';

/** Ab diesem Anteil des Limits wird der Zähler gelb. */
const WARN_AT = 0.9;

/** Bearbeiten von Charakter oder Nutzer, mit Zeichenzähler am festen Limit. */
export function PillarEditor({ pillar }: { pillar: Pillar }) {
  const { t } = useI18n();
  const remote = useRemote('memory.read', { pillar }, 'memory');
  const { attempt, error, client } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const stored = remote.data?.content ?? '';
  const limit = remote.data?.limit ?? 0;
  const text = draft ?? stored;
  const dirty = draft !== null && draft !== stored;
  const over = text.trim().length > limit;
  const tone = over ? 'danger' : text.length > limit * WARN_AT ? 'warning' : '';

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => {
      setSaved(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [saved]);

  const save = async () => {
    const ok = await attempt(() => client.request('memory.write', { pillar, content: text }));
    if (ok !== undefined) {
      setDraft(null);
      setSaved(true);
    }
  };

  return (
    <section className="pillar-editor">
      <p className="muted">
        {t(pillar === 'character' ? 'memory.character.hint' : 'memory.user.hint')}
      </p>
      <textarea
        className="memory-text"
        value={text}
        disabled={!remote.data}
        placeholder={t('memory.empty')}
        aria-label={t(pillar === 'character' ? 'memory.tab.character' : 'memory.tab.user')}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            if (dirty && !over) void save();
          }
        }}
      />
      <footer className="editor-footer">
        <span className={`counter ${tone}`}>
          {t('memory.counter', { used: text.trim().length, limit })}
        </span>
        {saved && (
          <span className="saved">
            <Icon name="check" size={16} />
            {t('common.saved')}
          </span>
        )}
        {dirty && (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setDraft(null);
            }}
          >
            {t('common.discard')}
          </button>
        )}
        <button
          type="button"
          className="button primary"
          disabled={!dirty || over}
          onClick={() => void save()}
        >
          {t('common.save')}
        </button>
      </footer>
      <ErrorNote error={error ?? remote.error} />
    </section>
  );
}

import type { JournalEntry } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { ErrorNote } from '../components.js';
import { formatDay, formatTime, groupByDay } from '../format.js';
import { useI18n } from '../i18n.js';
import { Icon } from '../icons.js';
import { useClient, useRemote, useTopic } from '../jarv.js';

const PAGE_SIZE = 50;

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);
  return debounced;
}

function Entry({ entry }: { entry: JournalEntry }) {
  const { locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  return (
    <li className="journal-entry">
      <time dateTime={entry.at}>{formatTime(entry.at, locale)}</time>
      <div>
        <p className="journal-request">
          <span className="chip">{entry.channel}</span>
          {entry.request}
        </p>
        <button
          type="button"
          className={`journal-response${expanded ? ' expanded' : ''}`}
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {entry.response}
        </button>
      </div>
    </li>
  );
}

function EntryList({ entries }: { entries: JournalEntry[] }) {
  const { locale } = useI18n();
  return (
    <>
      {groupByDay(entries, (e) => e.at).map(([day, group]) => (
        <section key={day} className="journal-day">
          <h3>{formatDay(group[0]?.at ?? day, locale)}</h3>
          <ul>
            {group.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Das Journal: neueste Einträge zuerst, ältere nachladbar, mit Volltextsuche. */
export function JournalView() {
  const { t } = useI18n();
  const client = useClient();
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 250);
  const [older, setOlder] = useState<JournalEntry[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRemote('journal.list', { limit: PAGE_SIZE }, 'journal');
  const results = useRemote('journal.search', { query: search }, null);
  useTopic('journal', results.reload);

  const entries = [...(latest.data ?? []), ...older];
  const loadOlder = async () => {
    const before = entries.at(-1)?.id;
    try {
      const page = await client.request('journal.list', { limit: PAGE_SIZE, before });
      setOlder((current) => [...current, ...page]);
      if (page.length < PAGE_SIZE) setExhausted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="journal">
      <p className="muted">{t('memory.journal.hint')}</p>
      <label className="search-field">
        <Icon name="search" size={18} />
        <input
          type="search"
          value={query}
          placeholder={t('memory.journal.search')}
          aria-label={t('memory.journal.search')}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
      </label>
      {search ? (
        results.data?.length === 0 ? (
          <p className="muted empty-state">{t('common.no_results')}</p>
        ) : (
          <EntryList entries={results.data ?? []} />
        )
      ) : entries.length === 0 ? (
        <p className="muted empty-state">
          {latest.data ? t('memory.journal.empty') : t('common.loading')}
        </p>
      ) : (
        <>
          <EntryList entries={entries} />
          {!exhausted && (latest.data?.length ?? 0) >= PAGE_SIZE && (
            <button
              type="button"
              className="button secondary load-more"
              onClick={() => void loadOlder()}
            >
              {t('memory.journal.older')}
            </button>
          )}
        </>
      )}
      <ErrorNote error={error ?? latest.error ?? results.error} />
    </section>
  );
}

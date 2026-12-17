import type { JournalEntry } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDay, formatTime, groupByDay } from '@/format';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useClient, useRemote, useTopic } from '@/jarv';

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
    <li className="grid grid-cols-[3rem_1fr] gap-3 py-3">
      <time dateTime={entry.at} className="pt-0.5 text-sm text-muted-foreground tabular-nums">
        {formatTime(entry.at, locale)}
      </time>
      <div className="grid min-w-0 gap-1">
        <p className="flex items-start gap-2 font-medium">
          <Badge variant="secondary" className="mt-0.5 text-muted-foreground">
            {entry.channel}
          </Badge>
          <span className="min-w-0 break-words">{entry.request}</span>
        </p>
        <button
          type="button"
          className={cn(
            'rounded-md text-left text-sm whitespace-pre-wrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            !expanded && 'line-clamp-3',
          )}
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
        <section key={day} className="grid">
          <h3 className="text-sm font-semibold">{formatDay(group[0]?.at ?? day, locale)}</h3>
          <ul className="divide-y">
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
    <section className="grid gap-4">
      <p className="text-muted-foreground">{t('memory.journal.hint')}</p>
      <SearchInput
        value={query}
        placeholder={t('memory.journal.search')}
        aria-label={t('memory.journal.search')}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      {search ? (
        results.data?.length === 0 ? (
          <EmptyState>{t('common.no_results')}</EmptyState>
        ) : (
          <EntryList entries={results.data ?? []} />
        )
      ) : entries.length === 0 ? (
        <EmptyState>{latest.data ? t('memory.journal.empty') : t('common.loading')}</EmptyState>
      ) : (
        <>
          <EntryList entries={entries} />
          {!exhausted && (latest.data?.length ?? 0) >= PAGE_SIZE && (
            <Button
              variant="secondary"
              className="justify-self-center"
              onClick={() => void loadOlder()}
            >
              {t('memory.journal.older')}
            </Button>
          )}
        </>
      )}
      <ErrorNote error={error ?? latest.error ?? results.error} />
    </section>
  );
}

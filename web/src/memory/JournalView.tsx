import type { ClientObject, JournalEntry } from '@jarvos/schema';
import { Bot, MessageSquare } from 'lucide-react';
import { useEffect, useState, useRef } from 'react';
import { ErrorNote } from '@/components/error-note';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDay, formatTime, groupByDay } from '@/format';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useClient, useJarvState, useRemote, useTopic } from '@/jarv';
import { JOB_ICONS } from '@/jobs/jobs';
import { routeHref } from '@/router';

const PAGE_SIZE = 50;
function mergeEntries(first: JournalEntry[], rest: JournalEntry[]) {
  return [...new Map([...rest, ...first].map((e) => [e.id, e])).values()].sort(
    (a, b) => b.id - a.id,
  );
}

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

/** Der Titel eines Eintrags: das Gespräch, der Wächter oder der Helfer bzw. Prozess. */
function useEntryTitle(entry: JournalEntry): string {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { kind, subject, conversationId } = entry;
  if (kind === 'conversation') {
    if (subject) return subject;
    const conversation = conversationId
      ? (objects[conversationId] as ClientObject<'conversation'> | undefined)
      : undefined;
    if (!conversation) return t('memory.journal.conversation');
    return conversation.data.kind === 'main'
      ? t('chat.main')
      : conversation.data.title || t('chat.untitled');
  }
  if (kind === 'agent' || kind === 'process') return subject || t(`jobs.type.${kind}`);
  return t(`jobs.watcher.${kind}`);
}

function Entry({ entry }: { entry: JournalEntry }) {
  const { t, locale } = useI18n();
  const { objects } = useJarvState();
  const [expanded, setExpanded] = useState(false);
  const title = useEntryTitle(entry);
  const conversation = entry.conversationId ? objects[entry.conversationId] : undefined;
  const Icon = entry.kind === 'conversation' ? MessageSquare : (JOB_ICONS[entry.kind] ?? Bot);
  return (
    <li className="grid grid-cols-[3rem_minmax(0,1fr)] gap-3 py-3">
      <time dateTime={entry.at} className="pt-0.5 text-sm text-muted-foreground tabular-nums">
        {formatTime(entry.at, locale)}
      </time>
      <div className="grid min-w-0 gap-1">
        <p className="flex items-start gap-2 font-medium">
          <Icon className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
          {entry.state && entry.state !== 'done' && (
            <Badge
              variant="secondary"
              className={cn('mt-0.5', entry.state === 'failed' && 'text-destructive')}
            >
              {t(`jobs.state.${entry.state}`)}
            </Badge>
          )}
        </p>
        {entry.summary && (
          <button
            type="button"
            className={cn(
              'rounded-md text-left text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
              !expanded && 'line-clamp-3',
            )}
            aria-expanded={expanded}
            onClick={() => {
              setExpanded(!expanded);
            }}
          >
            {entry.summary}
          </button>
        )}
        {entry.excerpt && (
          <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs wrap-anywhere text-muted-foreground">
            {entry.excerpt}
          </p>
        )}
        {conversation && (
          <a
            href={routeHref('chat', conversation.id)}
            className="justify-self-start text-sm text-primary underline-offset-2 hover:underline"
          >
            {t('memory.journal.open')}
          </a>
        )}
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

/**
 * Das Journal, die gemeinsame Chronik des Haushalts: neueste Einträge zuerst, ältere
 * nachladbar, mit Volltextsuche auch über den Wortlaut der Gespräche.
 */
export function JournalView() {
  const { t } = useI18n();
  const client = useClient();
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 250);
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [older, setOlder] = useState<JournalEntry[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRemote('journal.list', { limit: PAGE_SIZE }, 'journal');
  const results = useRemote('journal.search', { query: search }, null);
  useTopic('journal', results.reload);

  const [previous, setPrevious] = useState(latest.data);
  if (latest.data !== previous) {
    setPrevious(latest.data);
    if (previous && older.length) setOlder(mergeEntries(previous, older));
  }
  const entries = mergeEntries(latest.data ?? [], older);
  const loadOlder = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    const before = entries.at(-1)?.id;
    try {
      const page = await client.request('journal.list', { limit: PAGE_SIZE, before });
      setOlder((current) => mergeEntries(current, page));
      if (page.length < PAGE_SIZE) setExhausted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
      setLoading(false);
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
              disabled={loading}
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

import { newConversationAction, summarizeConversations } from '@jarvos/sdk';
import type { ConversationSummary } from '@jarvos/sdk';
import { House, LoaderCircle, Plus } from 'lucide-react';
import { useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { InlineEdit } from '@/components/inline-edit';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { formatDay } from '@/format';
import { useI18n } from '@/i18n';
import { useJarvState, useRemote } from '@/jarv';
import { cn } from '@/lib/utils';
import { navigate, routeHref } from '@/router';
import { useAction } from '@/useAction';

/** Wann zuletzt etwas los war, oder ein Kreisel, solange der Agent antwortet. */
function Activity({ summary }: { summary: ConversationSummary }) {
  const { t, locale } = useI18n();
  return (
    <span className="shrink-0 text-[11px] font-normal text-muted-foreground">
      {summary.busy ? (
        <LoaderCircle className="size-3.5 animate-spin" aria-label={t('chat.busy')} />
      ) : (
        formatDay(summary.lastActivity, locale)
      )}
    </span>
  );
}

function HistoryResults({
  query,
  onNavigate,
}: {
  query: string;
  onNavigate?: (() => void) | undefined;
}) {
  const { t, locale } = useI18n();
  const { objects } = useJarvState();
  const search = useRemote('history.search', { query }, null);
  const { attempt, client, error } = useAction();
  const [summarizing, setSummarizing] = useState(false);
  const [summary, setSummary] = useState<string | null | undefined>(undefined);

  const summarize = async () => {
    setSummarizing(true);
    try {
      const result = await attempt(() =>
        client.request('history.summarize', {
          query,
          language: locale.startsWith('de') ? 'de' : 'en',
        }),
      );
      setSummary(result);
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <div className="grid gap-1 overflow-y-auto">
      <ErrorNote error={search.error ?? error} />
      {search.data?.length === 0 && (
        <p className="px-2 text-sm text-muted-foreground">{t('common.no_results')}</p>
      )}
      {!!search.data?.length && (
        <Button
          size="sm"
          variant="secondary"
          className="justify-self-start"
          disabled={summarizing}
          onClick={() => void summarize()}
        >
          {summarizing ? t('chat.history.summarizing') : t('chat.history.summarize')}
        </Button>
      )}
      {summary !== undefined && (
        <p className="px-2 py-1 text-sm whitespace-pre-wrap" role="status">
          {summary ?? t('chat.history.summaryUnavailable')}
        </p>
      )}
      {search.data?.map((hit) => {
        const { id, kind, conversationId } = hit;
        const title =
          kind === 'message'
            ? hit.title || t('chat.main')
            : kind === 'archive'
              ? [t('chat.history.archive'), hit.title].filter(Boolean).join(' · ')
              : t('workspace.tab.watchers');
        const text = (
          <>
            <span className="truncate font-medium">{title}</span>
            <span className="line-clamp-2 text-muted-foreground">{hit.excerpt}</span>
          </>
        );
        const row = 'grid gap-0.5 rounded-xl px-2 py-2 text-sm';
        // Aus einem früheren System übernommene Gespräche gibt es nur im Archiv.
        if (kind === 'archive' && !(conversationId && objects[conversationId]))
          return (
            <div key={id} className={row}>
              {text}
            </div>
          );
        const href =
          kind === 'job'
            ? routeHref('workspace', 'watchers')
            : routeHref('chat', kind === 'message' ? `${conversationId}/${id}` : conversationId);
        return (
          <a key={id} href={href} className={cn(row, 'hover:bg-accent')} onClick={onNavigate}>
            {text}
          </a>
        );
      })}
    </div>
  );
}

/**
 * Die Gespräche: oben fest der Chat, darunter die Projekte mit „Neues Projekt“,
 * Umbenennen und Löschen.
 */
export function ConversationList({
  activeId,
  creatureName,
  onNavigate,
}: {
  activeId: string | null;
  creatureName: string;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const { objects, status } = useJarvState();
  const { run, error } = useAction();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const summaries = summarizeConversations(objects);
  const main = summaries.find((s) => s.conversation.data.kind === 'main');
  const projects = summaries.filter((s) => s !== main);

  const startNew = async () => {
    const empty = projects.find((s) => s.messageCount === 0);
    const id = empty?.conversation.id ?? (await run(newConversationAction));
    if (id) navigate('chat', id);
    onNavigate?.();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(query.trim());
        }}
      >
        <SearchInput
          value={query}
          maxLength={500}
          aria-label={t('chat.history.search')}
          placeholder={t('chat.history.search')}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!event.target.value) setSubmitted('');
          }}
        />
      </form>
      {submitted && <HistoryResults key={submitted} query={submitted} onNavigate={onNavigate} />}
      {!submitted && (
        <>
          {main && (
            <a
              href={routeHref('chat', main.conversation.id)}
              aria-current={main.conversation.id === activeId ? 'page' : undefined}
              className="flex items-center gap-2.5 rounded-2xl border bg-card px-3.5 py-3 text-sm font-semibold transition-colors hover:bg-accent aria-[current=page]:border-primary/60 aria-[current=page]:bg-primary/15"
              onClick={onNavigate}
            >
              <House className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate">{t('chat.main')}</span>
              <Activity summary={main} />
            </a>
          )}
          <div className="flex items-center justify-between gap-2 px-2.5">
            <h2 className="text-xs font-medium text-muted-foreground">{t('chat.projects')}</h2>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('chat.new_project')}
              title={t('chat.new_project')}
              disabled={status !== 'online'}
              onClick={() => void startNew()}
            >
              <Plus />
            </Button>
          </div>
          <ErrorNote error={error} />
          {projects.length === 0 && (
            <p className="px-2.5 text-xs text-muted-foreground">
              {t('chat.no_projects', { name: creatureName })}
            </p>
          )}
          <ul
            aria-label={t('chat.projects')}
            className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-0.5 overflow-y-auto"
          >
            {projects.map((summary) => {
              const { conversation } = summary;
              const active = conversation.id === activeId;
              return (
                <li
                  key={conversation.id}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group flex items-center gap-1.5 rounded-xl py-1 pr-1 pl-2.5 text-sm hover:bg-accent',
                    active && 'bg-accent font-semibold',
                  )}
                >
                  {active ? (
                    <InlineEdit
                      value={conversation.data.title}
                      placeholder={t('chat.untitled')}
                      label={t('chat.rename')}
                      className="flex-1"
                      onSave={(title) =>
                        void run({ type: 'object.update', id: conversation.id, changes: { title } })
                      }
                    />
                  ) : (
                    <a
                      href={routeHref('chat', conversation.id)}
                      className="min-w-0 flex-1 truncate"
                      onClick={onNavigate}
                    >
                      {conversation.data.title || t('chat.untitled')}
                    </a>
                  )}
                  <Activity summary={summary} />
                  <ConfirmButton
                    label={t('chat.delete')}
                    className={cn(
                      'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                      active && 'opacity-100',
                    )}
                    onConfirm={() => {
                      void run({ type: 'object.delete', id: conversation.id });
                      if (active) navigate('chat');
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

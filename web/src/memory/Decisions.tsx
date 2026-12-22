import { useEffect, useState } from 'react';
import { useRemote } from '@/jarv';
import { useAction } from '@/useAction';

import { useI18n } from '@/i18n';
import { formatDateTime } from '@/format';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { ConfirmButton } from '@/components/confirm-button';
import { Section } from '@/components/section';
import { ErrorNote } from '@/components/error-note';

/** Aktive Entscheidungen und Befehlsfreigaben mit Suche und Einzelwiderruf. */
export function Decisions() {
  const { t, locale } = useI18n();

  const { attempt, error, client } = useAction();
  const decisions = useRemote('decisions.list', {}, 'memory');
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 30000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const byCategory = new Map<
    string,
    { id: string; label: string; until: string | null; remove(): void }[]
  >();
  for (const decision of decisions.data ?? []) {
    if (decision.until && Date.parse(decision.until) <= now) continue;
    const category = decision.grant ? t('memory.decisions.shared') : decision.category;
    const entries = byCategory.get(category) ?? [];
    entries.push({
      id: decision.id,
      label: decision.grant ? t(`approval.risk.${decision.grant}`) : decision.text,
      until: decision.until,
      remove: () => {
        void attempt(() => client.request('decisions.delete', { id: decision.id }));
      },
    });
    byCategory.set(category, entries);
  }
  return (
    <>
      {decisions.data?.length === 0 && <EmptyState>{t('memory.decisions.empty')}</EmptyState>}
      {!!decisions.data?.length && (
        <SearchInput
          aria-label={t('memory.decisions.search')}
          placeholder={t('memory.decisions.search')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
      )}
      {Array.from(byCategory, ([title, items]) => ({ title, items })).map(({ title, items }) => {
        const results = items.filter((item) =>
          (title + ' ' + item.label).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
        );
        return (
          <Section key={title} title={title}>
            {results.length ? (
              <ul className="divide-y">
                {results.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="grid min-w-0 gap-1">
                      <span className="wrap-anywhere">{item.label}</span>
                      {item.until && (
                        <span className="text-xs text-muted-foreground">
                          {t('approvals.grants.until', {
                            time: formatDateTime(item.until, locale),
                          })}
                        </span>
                      )}
                      {!item.until && (
                        <span className="text-xs text-muted-foreground">
                          {t('approvals.grants.always')}
                        </span>
                      )}
                    </div>
                    <ConfirmButton
                      label={t('memory.decisions.remove') + ' ' + item.label}
                      onConfirm={() => {
                        item.remove();
                      }}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('common.no_results')}</p>
            )}
          </Section>
        );
      })}
      <ErrorNote error={error ?? decisions.error} />
    </>
  );
}

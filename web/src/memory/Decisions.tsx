import { useEffect, useState } from 'react';
import { useRemote } from '@/jarv';
import { useAction } from '@/useAction';
import { useSettings } from '@/settings';
import { useI18n } from '@/i18n';
import { formatDateTime } from '@/format';
import { SearchInput } from '@/components/search-input';
import { ConfirmButton } from '@/components/confirm-button';
import { Section } from '@/components/section';
import { ErrorNote } from '@/components/error-note';

/** Bestehende Regeln und wirksame Freigaben bleiben die einzige Datenquelle. */
export function Decisions() {
  const { t, locale } = useI18n();
  const settings = useSettings();
  const { run, attempt, error, client } = useAction();
  const rules = useRemote('memory.read', { pillar: 'rules' }, 'memory');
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
  const text = rules.data?.content ?? '';
  const lines = text.split('\n');
  const personal = lines
    .map((label, i) => ({
      label,
      id: String(i),
      remove: () => {
        void attempt(() =>
          client.request('memory.write', {
            pillar: 'rules',
            content: lines.filter((_, index) => index !== i).join('\n'),
            expected: text,
          }),
        );
      },
    }))
    .filter((item) => item.label.trim());
  const shared = (settings?.data.approvals.grants ?? [])
    .filter((g) => !g.until || Date.parse(g.until) > now)
    .map((g) => ({
      id: g.risk,
      label:
        t(`approval.risk.${g.risk}` as const) +
        ' · ' +
        (g.until
          ? t('approvals.grants.until', { time: formatDateTime(g.until, locale) })
          : t('approvals.grants.always')),
      remove: () => {
        if (settings)
          void run({
            type: 'object.update',
            id: settings.id,
            rev: settings.rev,
            changes: {
              approvals: {
                ...settings.data.approvals,
                grants: settings.data.approvals.grants.filter((other) => other !== g),
              },
            },
          });
      },
    }));
  return (
    <>
      <SearchInput
        aria-label={t('memory.decisions.search')}
        placeholder={t('memory.decisions.search')}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      {[
        { title: t('memory.decisions.personal'), items: personal },
        { title: t('memory.decisions.shared'), items: shared },
      ].map(({ title, items }) => {
        const results = items.filter((item) =>
          (title + ' ' + item.label).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
        );
        return (
          <Section key={title} title={title}>
            {results.length ? (
              <ul className="divide-y">
                {results.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 wrap-anywhere">{item.label}</span>
                    <ConfirmButton
                      label={t('memory.decisions.remove') + ' ' + item.label}
                      onConfirm={item.remove}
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
      <ErrorNote error={error ?? rules.error} />
    </>
  );
}

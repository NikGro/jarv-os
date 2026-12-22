import type { MoveChange, MoveStatus } from '@jarvos/schema';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useI18n } from '@/i18n';
import { describeRepeat } from '@/views/Triggers';

const GROUPS = ['memory', 'skill', 'trigger', 'note', 'journal'] as const;
type Group = (typeof GROUPS)[number];

function groupOf({ kind }: MoveChange): Group {
  return kind === 'user' || kind === 'character' ? 'memory' : kind;
}

function useDescribe(): (change: MoveChange) => { title: string; body: string } {
  const { t, locale } = useI18n();
  return (change) => {
    switch (change.kind) {
      case 'skill':
        return {
          title: change.name,
          body: [
            change.description,
            change.instructions,
            change.files.map(({ path }) => path).join('\n'),
          ]
            .filter(Boolean)
            .join('\n\n'),
        };
      case 'note':
        return { title: change.path, body: change.content };
      case 'journal':
        return {
          title: change.topic,
          body: [change.summary, change.details].filter(Boolean).join('\n\n'),
        };
      case 'trigger': {
        const { trigger } = change;
        const when =
          trigger.type === 'schedule'
            ? describeRepeat(trigger.repeat, locale, t)
            : trigger.type === 'watcher'
              ? trigger.command
              : 'Webhook';
        return { title: trigger.title, body: `${when}\n\n${trigger.run}` };
      }
      default:
        return { title: t(`memory.tab.${change.kind}`), body: change.content };
    }
  };
}

const pre =
  'max-h-64 overflow-auto rounded-xl bg-muted p-3 font-sans whitespace-pre-wrap wrap-anywhere';

/** Die Vorschläge des Helfers nach Art, alle vorausgewählt; übernommen wird in einem Schritt. */
export function MigrationReview({
  review,
  pending,
  onAccept,
}: {
  review: NonNullable<MoveStatus['review']>;
  pending: boolean;
  onAccept: (accept: number[]) => void;
}) {
  const { t } = useI18n();
  const describe = useDescribe();
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
  const items = review.changes.map((change, index) => ({ change, index, ...describe(change) }));
  const accepted = items.filter(({ index }) => !excluded.has(index)).map(({ index }) => index);

  return (
    <div className="grid min-w-0 gap-5">
      {review.changed && <p className="text-warning">{t('migration.changed')}</p>}
      {GROUPS.map((group) => {
        const members = items.filter(({ change }) => groupOf(change) === group);
        if (members.length === 0) return null;
        return (
          <section key={group} className="grid min-w-0 gap-2">
            <h3 className="font-medium">{t(`migration.kind.${group}`)}</h3>
            <ul className="grid min-w-0 divide-y rounded-2xl border">
              {members.map(({ change, index, title, body }) => (
                <li key={index} className="flex min-w-0 items-start gap-3 p-3">
                  <Checkbox
                    aria-label={title}
                    checked={!excluded.has(index)}
                    disabled={pending}
                    onCheckedChange={(checked) => {
                      const next = new Set(excluded);
                      if (checked === true) next.delete(index);
                      else next.add(index);
                      setExcluded(next);
                    }}
                  />
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer wrap-anywhere">{title}</summary>
                    <div className="mt-2 grid min-w-0 gap-2">
                      <pre className={pre}>{body}</pre>
                      {'previous' in change && change.previous && (
                        <>
                          <span className="text-muted-foreground">{t('migration.previous')}</span>
                          <pre className={pre}>{change.previous}</pre>
                        </>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {accepted.length > 0 && (
          <Button
            disabled={pending}
            onClick={() => {
              onAccept(accepted);
            }}
          >
            {t('migration.apply', { count: accepted.length })}
          </Button>
        )}
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => {
            if (review.changes.length === 0 || window.confirm(t('migration.confirm'))) onAccept([]);
          }}
        >
          {t('migration.discard')}
        </Button>
      </div>
    </div>
  );
}

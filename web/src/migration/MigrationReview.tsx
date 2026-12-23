import type { MoveChange, MoveStatus } from '@jarvos/schema';
import { Blocks, Brain, MessagesSquare, NotebookText, Zap, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useI18n } from '@/i18n';
import { Disclosure } from '@/components/disclosure';
import { describeRepeat } from '@/views/Triggers';

type Group = 'memory' | 'skill' | 'trigger' | 'note' | 'journal';

const groups: [Group, LucideIcon][] = [
  ['memory', Brain],
  ['skill', Blocks],
  ['trigger', Zap],
  ['note', NotebookText],
  ['journal', MessagesSquare],
];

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

/** Die Vorschläge nach Art zusammengefasst, alle ausgewählt; `children` sind weitere Zeilen. */
export function MigrationReview({
  review,
  pending,
  onAccept,
  children,
}: {
  review: NonNullable<MoveStatus['review']>;
  pending: boolean;
  onAccept: (accept: number[]) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const describe = useDescribe();
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
  const items = review.changes.map((change, index) => ({ change, index, ...describe(change) }));
  const accepted = items.filter(({ index }) => !excluded.has(index)).map(({ index }) => index);

  return (
    <>
      {review.changed && <p className="text-warning">{t('migration.changed')}</p>}
      <ul className="grid min-w-0 divide-y empty:hidden">
        {groups.map(([group, icon]) => {
          const members = items.filter(({ change }) => groupOf(change) === group);
          if (members.length === 0) return null;
          const chosen = members.filter(({ index }) => !excluded.has(index)).length;
          return (
            <li key={group}>
              <Disclosure
                icon={icon}
                label={t(`migration.kind.${group}`)}
                aside={
                  chosen === members.length
                    ? chosen
                    : t('migration.chosen', { count: chosen, total: members.length })
                }
              >
                <ul className="grid min-w-0">
                  {members.map(({ change, index, title, body }) => (
                    <li key={index} className="flex min-w-0 items-start gap-3">
                      <Checkbox
                        className="mt-3"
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
                      <Disclosure label={title}>
                        <div className="grid max-h-72 min-w-0 gap-3 overflow-auto whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                          <p>{body}</p>
                          {'previous' in change && change.previous && (
                            <p>
                              <span className="font-medium">{t('migration.previous')}</span>
                              {`\n${change.previous}`}
                            </p>
                          )}
                        </div>
                      </Disclosure>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            </li>
          );
        })}
        {children}
      </ul>
      <div className="flex flex-wrap gap-2">
        {accepted.length > 0 && (
          <Button
            disabled={pending}
            onClick={() => {
              onAccept(accepted);
            }}
          >
            {accepted.length === items.length
              ? t('migration.applyAll')
              : t('migration.apply', { count: accepted.length })}
          </Button>
        )}
        <Button
          variant={accepted.length > 0 ? 'outline' : 'default'}
          disabled={pending}
          onClick={() => {
            if (items.length === 0 || window.confirm(t('migration.confirm'))) onAccept([]);
          }}
        >
          {t(items.length === 0 ? 'migration.close' : 'migration.discard')}
        </Button>
      </div>
    </>
  );
}

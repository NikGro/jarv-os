import type { MessageKey } from '@jarvos/i18n';
import type { Consumption, ConsumptionPurpose } from '@jarvos/schema';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Meter } from '@/components/meter';
import { Section } from '@/components/section';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { sharesByPurpose } from '@/consumption/shares';
import { useI18n } from '@/i18n';
import { useAction } from '@/useAction';

const DAYS = 7;

const purposeKeys: Record<ConsumptionPurpose, MessageKey> = {
  chat: 'consumption.chat',
  helper: 'consumption.helper',
  import: 'consumption.import',
  heartbeat: 'consumption.heartbeat',
  discovery: 'consumption.discovery',
  learning: 'consumption.learning',
  sync: 'consumption.sync',
  tasks: 'consumption.tasks',
  search: 'consumption.search',
  memory: 'consumption.memory',
};

/** Wofür das Kontingent in den letzten Tagen gebraucht wurde; die Zahlen dazu klappen auf. */
export function ConsumptionSettings() {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const [entries, setEntries] = useState<Consumption[] | null>(null);
  useEffect(() => {
    void attempt(async () => {
      setEntries(await client.request('consumption.read', { days: DAYS }));
    });
    // Einmal beim Öffnen; `attempt` entsteht bei jedem Zeichnen neu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const number = new Intl.NumberFormat(locale, { notation: 'compact' });
  const shares = sharesByPurpose(entries ?? []);
  return (
    <Section description={t('consumption.hint', { days: DAYS })}>
      {entries && shares.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('consumption.empty')}</p>
      )}
      {shares.length > 0 && (
        <>
          <div className="grid gap-4">
            {shares.map(({ purpose, share }) => (
              <Meter key={purpose} label={t(purposeKeys[purpose])} value={share * 100} />
            ))}
          </div>
          <Collapsible>
            <CollapsibleTrigger className="group/details flex cursor-pointer items-center gap-1.5 rounded-lg text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <ChevronRight
                className="size-4 transition-transform group-data-[state=open]/details:rotate-90"
                aria-hidden="true"
              />
              {t('consumption.details')}
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="grid gap-3 pt-3 text-sm">
                {shares.flatMap(({ purpose, models }) =>
                  models.map((entry) => (
                    <li key={`${purpose} ${entry.model}`} className="grid gap-0.5">
                      <span>
                        {t(purposeKeys[purpose])}{' '}
                        <span className="text-muted-foreground">{entry.model}</span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {t('consumption.tokens', {
                          runs: entry.runs,
                          input: number.format(entry.input + entry.cacheWrite),
                          cached: number.format(entry.cacheRead),
                          output: number.format(entry.output),
                        })}
                      </span>
                    </li>
                  )),
                )}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </>
      )}
      <ErrorNote error={error} />
    </Section>
  );
}

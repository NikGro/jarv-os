import { ApprovalMode } from '@jarvos/schema';
import { TriangleAlert } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { routeHref } from '@/router';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useSettings } from '@/settings';
import { useAction } from '@/useAction';

/**
 * Wie streng Befehle des Agenten freigegeben werden, für alle Personen; dazu die
 * Freigaben für heute und für immer stehen bei den Entscheidungen.
 */
export function ApprovalSettings({ creatureName }: { creatureName: string }) {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  if (!settings) return null;
  const { approvals } = settings.data;
  const update = (changes: Partial<typeof approvals>) =>
    void run({
      type: 'object.update',
      id: settings.id,
      changes: { approvals: { ...approvals, ...changes } },
    });
  return (
    <>
      <Section
        title={t('approvals.mode')}
        description={t('approvals.mode.text', { name: creatureName })}
      >
        <Segmented
          label={t('approvals.mode')}
          value={approvals.mode}
          className="justify-self-start"
          options={ApprovalMode.options.map((value) => ({
            value,
            label: t(`approvals.mode.${value}`),
          }))}
          onChange={(mode) => {
            update({ mode });
          }}
        />
        <p className="text-sm text-muted-foreground">
          {t(`approvals.mode.${approvals.mode}.hint`, { name: creatureName })}
        </p>
        {approvals.mode === 'open' && (
          <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
            <span>{t('approvals.mode.open.warning', { name: creatureName })}</span>
          </p>
        )}
        <ErrorNote error={error} />
      </Section>
      <Button asChild variant="link" className="justify-self-start px-0">
        <a href={routeHref('memory', 'decisions')}>{t('memory.tab.decisions')}</a>
      </Button>
    </>
  );
}

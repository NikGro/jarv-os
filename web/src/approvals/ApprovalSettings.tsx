import { ApprovalMode, type ApprovalGrant } from '@jarvos/schema';
import { TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { IconButton } from '@/components/icon-button';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useSettings } from '@/settings';
import { useAction } from '@/useAction';

/**
 * Wie streng Befehle des Agenten freigegeben werden, für alle Personen; dazu die
 * Freigaben für heute und für immer, die sich hier zurücknehmen lassen.
 */
export function ApprovalSettings({ creatureName }: { creatureName: string }) {
  const { t, locale } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  // Abgelaufene Freigaben für heute blendet die Seite aus; der Zeitpunkt des Öffnens genügt.
  const [now] = useState(Date.now);
  if (!settings) return null;
  const { approvals } = settings.data;
  const grants = approvals.grants.filter((g) => g.until === null || Date.parse(g.until) > now);
  const update = (changes: Partial<typeof approvals>) =>
    void run({
      type: 'object.update',
      id: settings.id,
      changes: { approvals: { ...approvals, ...changes } },
    });
  const revoke = (grant: ApprovalGrant) => {
    update({ grants: approvals.grants.filter((g) => g !== grant) });
  };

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
      <Section title={t('approvals.grants')} description={t('approvals.grants.text')}>
        {grants.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('approvals.grants.empty')}</p>
        ) : (
          <ul className="divide-y">
            {grants.map((grant) => (
              <li key={grant.risk} className="flex items-center gap-3 py-2">
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-medium">{t(`approval.risk.${grant.risk}`)}</span>
                  <span className="text-sm text-muted-foreground">
                    {grant.until
                      ? t('approvals.grants.until', { time: formatDateTime(grant.until, locale) })
                      : t('approvals.grants.always')}
                  </span>
                </div>
                <IconButton
                  icon={X}
                  label={t('approvals.grants.revoke')}
                  onClick={() => {
                    revoke(grant);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

import { SINGLE_RISKS, type ApprovalScope, type JarvObject } from '@jarvos/schema';
import { ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';

const wider: readonly Exclude<ApprovalScope, 'once'>[] = ['session', 'day', 'always'];

/**
 * Eine Rückfrage des Agenten vor einem Befehl. Offen bietet sie die Freigaben an
 * (einmal, für diese Sitzung, für heute, für immer) oder das Ablehnen; danach zeigt sie,
 * wie entschieden wurde.
 */
export function ApprovalCard({
  approval,
  creatureName,
}: {
  approval: JarvObject<'approval'>;
  creatureName: string;
}) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const { command, risk, state, scope } = approval.data;
  const pending = state === 'pending';
  const single = SINGLE_RISKS.includes(risk);
  const decide = (decision: ApprovalScope | 'deny') =>
    void attempt(() => client.request('approvals.decide', { id: approval.id, decision }));

  const Icon = state === 'approved' ? ShieldCheck : pending ? ShieldAlert : ShieldX;
  return (
    <div className="grid max-w-xl gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-xl',
            state === 'approved'
              ? 'bg-primary/12 text-primary'
              : pending
                ? 'bg-warning/15 text-warning'
                : 'bg-muted text-muted-foreground',
          )}
        >
          <Icon className="size-4.5" aria-hidden="true" />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <strong className="font-semibold">{t('approval.title', { name: creatureName })}</strong>
          <span className="text-sm text-muted-foreground">{t(`approval.risk.${risk}`)}</span>
        </div>
      </div>
      <code className="max-h-40 overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">
        {command}
      </code>
      {pending ? (
        <div className="grid gap-2">
          {!single && <p className="text-xs text-muted-foreground">{t('approval.shared')}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                decide('once');
              }}
            >
              {t('approval.once')}
            </Button>
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={() => {
                decide('deny');
              }}
            >
              {t('approval.deny')}
            </Button>
          </div>
          {!single && (
            <div className="flex flex-wrap gap-2">
              {wider.map((option) => (
                <Button
                  key={option}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    decide(option);
                  }}
                >
                  {t(`approval.${option}`)}
                </Button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {state === 'approved' && scope
            ? t(`approval.approved.${scope}`)
            : t(`approval.state.${state}`)}
        </p>
      )}
      <ErrorNote error={error} />
    </div>
  );
}

import { AiProvider, type AccountState, type AccountStatus } from '@jarvos/schema';
import { ChevronDown, Unplug } from 'lucide-react';
import { useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { ProviderLogo } from '@/components/provider-logo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/format';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';
import { ClaudeForm } from './ClaudeForm';
import { ProviderForm } from './ProviderForm';
import { UsageWindows } from './UsageWindows';
import { needsConnection, useAccount } from './useAccount';

const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN';
const names: Record<AiProvider, string> = { claude: 'Claude', openai: 'ChatGPT', gemini: 'Gemini' };

function AccountBadge({ state }: { state: AccountState }) {
  const { t } = useI18n();
  const tone: Record<AccountState, string> = {
    working: 'bg-success/15 text-success',
    unchecked: 'bg-warning/15 text-warning',
    missing: 'bg-muted text-muted-foreground',
    rejected: 'bg-destructive/15 text-destructive',
  };
  return (
    <Badge variant="secondary" className={tone[state]}>
      {t(`account.state.${state}`)}
    </Badge>
  );
}

/** Der Anbieter, mit dem das Wesen gerade denkt: Modell, Herkunft, Kontingent, trennen. */
function ActiveProvider({ account }: { account: AccountStatus }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const [pending, setPending] = useState(false);
  const { provider } = account;
  const run = async (call: () => Promise<unknown>) => {
    setPending(true);
    await attempt(call);
    setPending(false);
  };
  const facts = [
    account.model,
    !provider && account.source === 'env' && t('account.source.env', { variable: TOKEN_ENV }),
    account.lastOkAt && t('account.last_ok', { time: formatDateTime(account.lastOkAt, locale) }),
  ].filter(Boolean);
  return (
    <div className="grid gap-4">
      {facts.length > 0 && (
        <p className="text-sm wrap-anywhere text-muted-foreground">{facts.join(' · ')}</p>
      )}
      {(!provider || account.login === 'chatgpt') && <UsageWindows />}
      <div className="flex flex-wrap items-center gap-2">
        {!provider && (
          <Button
            variant="secondary"
            size="sm"
            disabled={pending}
            onClick={() => void run(() => client.request('account.check', {}))}
          >
            {t(pending ? 'account.checking' : 'account.check')}
          </Button>
        )}
        {(provider || account.source === 'stored') && (
          <ConfirmButton
            icon={Unplug}
            showLabel
            label={t('account.disconnect')}
            confirmLabel={t('account.confirm_disconnect')}
            onConfirm={() => void run(() => client.request('account.disconnect', {}))}
          />
        )}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

/** Der Anbieter ist verbunden, aber gerade nicht aktiv: Ein Tipp genügt zum Wechseln. */
function SwitchProvider({ provider }: { provider: AiProvider }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  return (
    <div className="grid justify-items-start gap-2">
      <Button onClick={() => void attempt(() => client.request('account.switch', { provider }))}>
        {t('api.switch', { provider: names[provider] })}
      </Button>
      <ErrorNote error={error} />
    </div>
  );
}

/**
 * Die KI-Anbieter als Liste: Der aktive ist markiert, ein Tipp klappt Zustand oder Anmeldung
 * auf. Verbindet sich ein anderer, übernimmt er.
 */
export function Providers() {
  const { t } = useI18n();
  const account = useAccount();
  const connected = !!account && !needsConnection(account);
  const active: AiProvider | null = account
    ? (account.provider ?? (account.state === 'missing' ? null : 'claude'))
    : null;
  const [chosen, setChosen] = useState<{
    provider: AiProvider | null;
    active: AiProvider | null;
  }>();
  // Hat der Anbieter gewechselt, zeigt die Liste wieder den aktiven.
  const open = chosen?.active === active ? chosen.provider : active;
  if (!account) return null;
  return (
    <ul className="grid gap-2">
      {AiProvider.options.map((provider) => {
        const isActive = provider === active;
        const isOpen = provider === open;
        return (
          <Collapsible
            asChild
            key={provider}
            open={isOpen}
            onOpenChange={(next) => {
              setChosen({ provider: next ? provider : null, active });
            }}
          >
            <li
              className={cn(
                'min-w-0 rounded-2xl border bg-card transition-colors',
                isActive && 'border-primary/60',
              )}
            >
              <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-3 rounded-2xl p-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <ProviderLogo provider={provider} className="size-7" />
                <span className="grid min-w-0 flex-1">
                  <span className="font-medium">{names[provider]}</span>
                  <span className="text-sm text-muted-foreground">{t(`api.via.${provider}`)}</span>
                </span>
                {isActive && <AccountBadge state={account.state} />}
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform',
                    isOpen && 'rotate-180',
                  )}
                />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="grid min-w-0 gap-3 px-4 pb-4">
                  {isActive && account.state === 'rejected' && (
                    <p className="text-sm text-destructive">{t('api.rejected')}</p>
                  )}
                  {isActive && connected ? (
                    <ActiveProvider account={account} />
                  ) : !isActive && account.connected.includes(provider) ? (
                    <SwitchProvider provider={provider} />
                  ) : provider === 'claude' ? (
                    <ClaudeForm />
                  ) : (
                    <ProviderForm provider={provider} />
                  )}
                </div>
              </CollapsibleContent>
            </li>
          </Collapsible>
        );
      })}
    </ul>
  );
}

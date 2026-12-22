import type { AccountState, AccountStatus } from '@jarvos/schema';
import { ChevronDown, Unplug } from 'lucide-react';
import { useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { ProviderLogo } from '@/components/provider-logo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';
import { ClaudeForm } from './ClaudeForm';
import { ProviderForm } from './ProviderForm';
import { UsageWindows } from './UsageWindows';
import { needsConnection, useAccount } from './useAccount';

const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN';
const PROVIDERS = ['claude', 'openai', 'gemini'] as const;
type Provider = (typeof PROVIDERS)[number];
const names: Record<Provider, string> = { claude: 'Claude', openai: 'ChatGPT', gemini: 'Gemini' };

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
            onConfirm={() =>
              void run(() =>
                provider
                  ? client.request('account.api', null)
                  : client.request('account.disconnect', {}),
              )
            }
          />
        )}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

/** Claude ist noch angemeldet, während ein anderer Anbieter aktiv ist: Ein Tipp genügt. */
function ReturnToClaude() {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  return (
    <div className="grid justify-items-start gap-2">
      <Button onClick={() => void attempt(() => client.request('account.api', null))}>
        {t('api.returnClaude')}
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
  const active: Provider | null = account
    ? (account.provider ?? (account.state === 'missing' ? null : 'claude'))
    : null;
  const [chosen, setChosen] = useState<{ provider: Provider | null; active: Provider | null }>();
  // Hat der Anbieter gewechselt, zeigt die Liste wieder den aktiven.
  const open = chosen?.active === active ? chosen.provider : active;
  if (!account) return null;
  return (
    <ul className="grid gap-2">
      {PROVIDERS.map((provider) => {
        const isActive = provider === active;
        const isOpen = provider === open;
        return (
          <li
            key={provider}
            className={cn(
              'min-w-0 rounded-2xl border bg-card transition-colors',
              isActive && 'border-primary/60',
            )}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              className="flex w-full items-center gap-3 rounded-2xl p-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => {
                setChosen({ provider: isOpen ? null : provider, active });
              }}
            >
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
            </button>
            {isOpen && (
              <div className="grid min-w-0 gap-3 px-4 pb-4">
                {isActive && account.state === 'rejected' && (
                  <p className="text-sm text-destructive">{t('api.rejected')}</p>
                )}
                {isActive && connected ? (
                  <ActiveProvider account={account} />
                ) : provider === 'claude' ? (
                  account.claudeAvailable ? (
                    <ReturnToClaude />
                  ) : (
                    <ClaudeForm />
                  )
                ) : (
                  <ProviderForm provider={provider} />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

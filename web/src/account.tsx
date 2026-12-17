import type { AccountState, AccountStatus } from '@jarvos/schema';
import { useState, type SubmitEvent } from 'react';
import { Eye, EyeOff, Unplug } from 'lucide-react';
import { ConfirmButton } from '@/components/confirm-button';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useClient, useJarvState, useRemote } from '@/jarv';

const SETUP_COMMAND = 'claude setup-token';
const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN';

/** Zustand des Claude-Kontos, live gehalten über Änderungsmeldungen des Cores. */
export function useAccount(): AccountStatus | undefined {
  return useRemote('account.status', {}, 'account').data;
}

/** Ob der Agent sicher nicht antworten kann und der Nutzer zuerst verbinden muss. */
export function needsConnection(account: AccountStatus | undefined): boolean {
  return account?.state === 'missing' || account?.state === 'rejected';
}

export function AccountBadge({ state }: { state: AccountState }) {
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

/** Anleitung und Eingabe für das Token aus `claude setup-token`. */
export function ConnectForm({ onConnected }: { onConnected?: () => void }) {
  const { t } = useI18n();
  const jarv = useClient();
  const { status } = useJarvState();
  const [token, setToken] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    jarv
      .request('account.connect', { token })
      .then(() => {
        setToken('');
        onConnected?.();
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setPending(false);
      });
  };

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <ol className="grid list-decimal gap-2 pl-5 text-sm">
        <li>
          {t('account.step1')}
          <span className="mt-1 flex w-fit items-center gap-1 rounded-lg bg-muted py-0.5 pr-0.5 pl-2.5">
            <code className="font-mono text-xs">{SETUP_COMMAND}</code>
            <CopyButton text={SETUP_COMMAND} label={t('common.copy')} />
          </span>
        </li>
        <li>{t('account.step2')}</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Input
            className="pr-11 font-mono"
            aria-label={t('account.token')}
            type={visible ? 'text' : 'password'}
            value={token}
            placeholder="sk-ant-oat01-…"
            autoComplete="off"
            spellCheck={false}
            disabled={pending}
            onChange={(e) => {
              setToken(e.target.value);
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-1 right-1 text-muted-foreground"
            aria-label={visible ? t('account.hide') : t('account.show')}
            title={visible ? t('account.hide') : t('account.show')}
            aria-pressed={visible}
            onClick={() => {
              setVisible((v) => !v);
            }}
          >
            {visible ? <EyeOff /> : <Eye />}
          </Button>
        </div>
        <Button type="submit" disabled={pending || !token.trim() || status !== 'online'}>
          {pending ? t('account.checking') : t('account.connect')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t('account.privacy')}</p>
      <ErrorNote error={error} />
    </form>
  );
}

/** Verbundenes Konto: Herkunft, letzte erfolgreiche Anfrage, prüfen, ersetzen, trennen. */
function ConnectedAccount({ account }: { account: AccountStatus }) {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const [replacing, setReplacing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = (method: 'account.check' | 'account.disconnect') => {
    setPending(true);
    setError(null);
    jarv
      .request(method, {})
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setPending(false);
      });
  };

  if (replacing) {
    return (
      <>
        <ConnectForm
          onConnected={() => {
            setReplacing(false);
          }}
        />
        <Button
          variant="link"
          className="h-auto justify-self-start p-0"
          onClick={() => {
            setReplacing(false);
          }}
        >
          {t('common.back')}
        </Button>
      </>
    );
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {account.source === 'env'
          ? t('account.source.env', { variable: TOKEN_ENV })
          : t('account.source.stored')}
        {account.lastOkAt && (
          <> {t('account.last_ok', { time: formatDateTime(account.lastOkAt, locale) })}</>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => {
            run('account.check');
          }}
        >
          {pending ? t('account.checking') : t('account.check')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setReplacing(true);
          }}
        >
          {t('account.replace')}
        </Button>
        {account.source === 'stored' && (
          <ConfirmButton
            icon={Unplug}
            showLabel
            label={t('account.disconnect')}
            confirmLabel={t('account.confirm_disconnect')}
            onConfirm={() => {
              run('account.disconnect');
            }}
          />
        )}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

/** Bereich in den Einstellungen. */
export function AccountSettings() {
  const { t } = useI18n();
  const account = useAccount();
  return (
    <Section>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">{t('account.hint')}</p>
        {account && <AccountBadge state={account.state} />}
      </div>
      {account?.state === 'rejected' && (
        <p className="text-sm text-destructive">{t('account.rejected_hint')}</p>
      )}
      {account &&
        (needsConnection(account) ? <ConnectForm /> : <ConnectedAccount account={account} />)}
    </Section>
  );
}

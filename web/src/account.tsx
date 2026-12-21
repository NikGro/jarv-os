import { ApiAccount, ProviderPicker } from './ApiAccount';
import type { AccountState, AccountStatus, UsageWindow } from '@jarvos/schema';
import { useEffect, useState, type SubmitEvent } from 'react';
import { ExternalLink, Eye, EyeOff, Loader2, LogIn, RotateCcw, Unplug } from 'lucide-react';
import { ConfirmButton } from '@/components/confirm-button';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Meter } from '@/components/meter';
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

/** Fallback: das Token aus `claude setup-token` auf einem anderen Rechner selbst einfügen. */
function TokenForm({ onConnected }: { onConnected?: (() => void) | undefined }) {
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
      <ErrorNote error={error} />
    </form>
  );
}

type LoginStep = { step: 'idle' } | { step: 'starting' } | { step: 'code'; url: string };

/**
 * Anmeldung per Knopf: Der Core startet `claude setup-token` im Hintergrund, die Person
 * meldet sich bei Claude an und fügt den Code ein, den Claude danach zeigt.
 */
function LoginFlow({ onConnected }: { onConnected?: (() => void) | undefined }) {
  const { t } = useI18n();
  const jarv = useClient();
  const { status } = useJarvState();
  const [login, setLogin] = useState<LoginStep>({ step: 'idle' });
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Eine offene Anmeldung läuft im Core weiter, auch wenn die Seite neu lädt, etwa wenn das
  // Handy beim Wechsel in den Browser den Tab verwirft. Hier geht es dann an derselben Stelle weiter.
  useEffect(() => {
    if (status !== 'online') return;
    let active = true;
    jarv
      .request('account.login.pending', {})
      .then(({ url }) => {
        if (active && url)
          setLogin((current) => (current.step === 'idle' ? { step: 'code', url } : current));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [jarv, status]);

  const start = () => {
    setLogin({ step: 'starting' });
    setError(null);
    setCode('');
    jarv
      .request('account.login.start', {})
      .then(({ url }) => {
        setLogin({ step: 'code', url });
      })
      .catch((e: unknown) => {
        setLogin({ step: 'idle' });
        setError(e instanceof Error ? e.message : String(e));
      });
  };

  const finish = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    jarv
      .request('account.login.finish', { code })
      .then(() => {
        setLogin({ step: 'idle' });
        onConnected?.();
      })
      .catch((e: unknown) => {
        // Claude Code beendet sich nach einem Fehler; eine neue Anmeldung braucht einen neuen Link
        setLogin({ step: 'idle' });
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setPending(false);
      });
  };

  if (login.step !== 'code') {
    return (
      <div className="grid justify-items-start gap-3">
        <Button
          size="lg"
          onClick={start}
          disabled={login.step === 'starting' || status !== 'online'}
        >
          {login.step === 'starting' ? <Loader2 className="animate-spin" /> : <LogIn />}
          {login.step === 'starting' ? t('account.login.starting') : t('account.login.start')}
        </Button>
        <ErrorNote error={error} />
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={finish}>
      <ol className="grid gap-4">
        <li className="grid gap-2">
          <span className="flex items-center gap-2 text-sm font-medium">
            <StepNumber value={1} />
            {t('account.login.step1')}
          </span>
          <div className="flex flex-wrap items-center gap-2 pl-8">
            <Button asChild>
              <a href={login.url} target="_blank" rel="noreferrer">
                <ExternalLink />
                {t('account.login.open')}
              </a>
            </Button>
            <CopyButton text={login.url} label={t('account.login.copy')} />
          </div>
        </li>
        <li className="grid gap-2">
          <span className="flex items-center gap-2 text-sm font-medium">
            <StepNumber value={2} />
            {t('account.login.step2')}
          </span>
          <div className="flex flex-wrap gap-2 pl-8">
            <Input
              className="min-w-0 flex-1 basis-56 font-mono"
              aria-label={t('account.login.code')}
              placeholder={t('account.login.code')}
              value={code}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              onChange={(e) => {
                setCode(e.target.value);
              }}
            />
            <Button type="submit" disabled={pending || !code.trim()}>
              {pending ? t('account.checking') : t('account.connect')}
            </Button>
          </div>
        </li>
      </ol>
      <Button
        type="button"
        variant="link"
        className="h-auto justify-self-start p-0 text-muted-foreground"
        onClick={start}
      >
        <RotateCcw />
        {t('account.login.restart')}
      </Button>
      <ErrorNote error={error} />
    </form>
  );
}

function StepNumber({ value }: { value: number }) {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
      {value}
    </span>
  );
}

/** Verbinden mit Claude: per Knopf, wahlweise mit einem selbst erzeugten Token. */
export function ConnectForm({ onConnected }: { onConnected?: () => void }) {
  return (
    <ProviderPicker onConnected={onConnected}>
      <ClaudeForm onConnected={onConnected} />
    </ProviderPicker>
  );
}
function ClaudeForm({ onConnected }: { onConnected?: (() => void) | undefined }) {
  const { t } = useI18n();
  const [manual, setManual] = useState(false);
  return (
    <div className="grid gap-3">
      {manual ? <TokenForm onConnected={onConnected} /> : <LoginFlow onConnected={onConnected} />}
      <p className="text-xs text-muted-foreground">{t('account.privacy')}</p>
      <Button
        type="button"
        variant="link"
        className="h-auto justify-self-start p-0 text-xs"
        onClick={() => {
          setManual((m) => !m);
        }}
      >
        {manual ? t('account.guided') : t('account.manual')}
      </Button>
    </div>
  );
}

/** Ab diesem Anteil wird ein Kontingent als knapp hervorgehoben. */
const USAGE_WARNING_PERCENT = 80;

/**
 * Wie viel von den Kontingenten des Abos verbraucht ist und wann sie wieder frei werden.
 * Nennt Claude keine Zahlen, bleibt der Bereich weg.
 */
function UsageWindows() {
  const { t, locale } = useI18n();
  const windows = useRemote('account.usage', {}, 'account').data;
  if (!windows?.length) return null;
  const label = (window: UsageWindow) =>
    window.kind === 'model'
      ? t('account.usage.model', { model: window.label ?? '' })
      : t(`account.usage.${window.kind}`);
  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-medium">{t('account.usage.title')}</h3>
      {windows.map((window) => (
        <Meter
          key={`${window.kind}-${window.label ?? ''}`}
          label={label(window)}
          value={window.utilization}
          hint={
            window.resetsAt &&
            t('account.usage.resets', { time: formatDateTime(window.resetsAt, locale) })
          }
          className={
            window.utilization >= 100
              ? 'bg-destructive'
              : window.utilization >= USAGE_WARNING_PERCENT
                ? 'bg-warning'
                : undefined
          }
        />
      ))}
    </div>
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
          {t('api.change')}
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
      <UsageWindows />
    </div>
  );
}

/** Bereich in den Einstellungen. */
export function AccountSettings() {
  const { t } = useI18n();
  const account = useAccount();
  if (account?.provider)
    return (
      <Section>
        <ApiAccount
          key={JSON.stringify([account.provider, account.model, account.login])}
          account={account}
        >
          <ClaudeForm />
        </ApiAccount>
        {account.login === 'chatgpt' && <UsageWindows />}
      </Section>
    );
  return (
    <Section>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="font-medium">{needsConnection(account) ? t('api.choose') : 'Claude'}</span>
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

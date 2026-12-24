import { useEffect, useState, type SubmitEvent } from 'react';
import { ExternalLink, Eye, EyeOff, Loader2, LogIn, RotateCcw } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { useClient, useConnectionStatus } from '@/jarv';

const SETUP_COMMAND = 'claude setup-token';

/** Fallback: das Token aus `claude setup-token` auf einem anderen Rechner selbst einfügen. */
function TokenForm() {
  const { t } = useI18n();
  const jarv = useClient();
  const status = useConnectionStatus();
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
function LoginFlow() {
  const { t } = useI18n();
  const jarv = useClient();
  const status = useConnectionStatus();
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
export function ClaudeForm() {
  const { t } = useI18n();
  const [manual, setManual] = useState(false);
  return (
    <div className="grid gap-3">
      {manual ? <TokenForm /> : <LoginFlow />}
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

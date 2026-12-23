import {
  PASSWORD_MIN_LENGTH,
  type AuthStatus,
  type LoginRequest,
  type SessionInfo,
} from '@jarvos/schema';
import { useEffect, useState, type SubmitEvent } from 'react';
import { LogOut, X } from 'lucide-react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Creature } from '@/creature/Creature';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { useClient, useRemote } from '@/jarv';
import { canHandOff, Handoff } from '@/onboarding/Handoff';

/** Schickt eine Anfrage an `/auth/*` und wirft den Fehlertext des Cores. */
async function authPost(path: 'setup' | 'login' | 'logout', body: object): Promise<void> {
  const response = await fetch(`/auth/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(error ?? response.statusText);
  }
}

/** Ein Passwortfeld mit Beschriftung. */
export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  hint,
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  hint?: string;
  autoFocus?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <Input
        type="password"
        value={value}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </Field>
  );
}

/** Richtet beim ersten Start das Konto ein und meldet anschließend jedes Gerät damit an. */
export function AuthScreen() {
  const { t } = useI18n();
  const jarv = useClient();
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState(canHandOff);

  const mode = status?.configured === false ? 'setup' : 'login';
  const waiting = handoff && mode === 'setup';

  useEffect(() => {
    let current = true;
    const check = () => {
      fetch('/auth/status')
        .then((response) => response.json() as Promise<AuthStatus>)
        .then((result) => {
          if (!current) return;
          setError(null);
          // Schon angemeldet, etwa in einem anderen Tab: einfach neu verbinden.
          if (result.authenticated) jarv.reconnect();
          else setStatus(result);
        })
        .catch(() => {
          if (current) setError(t('auth.unreachable'));
        });
    };
    check();
    // Entsteht das Konto inzwischen auf dem Handy, folgt hier die Anmeldung.
    const timer = waiting ? setInterval(check, 3000) : undefined;
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [jarv, t, waiting]);

  // Wer ein neues Konto anlegt, wiederholt das Passwort
  const setup = mode !== 'login';
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (setup && password !== repeat) {
      setError(t('auth.mismatch'));
      return;
    }
    setPending(true);
    setError(null);
    authPost(mode, { username, password } satisfies LoginRequest)
      .then(() => {
        jarv.reconnect();
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setPending(false);
      });
  };

  return (
    <main className="grid h-(--free-height) place-items-center overflow-y-auto p-4">
      <form
        className="grid w-full max-w-sm justify-items-center gap-4 rounded-3xl border bg-card p-7 shadow-xl backdrop-blur-xl"
        onSubmit={submit}
      >
        <Creature size={120} mood={pending ? 'thinking' : 'awake'} />
        {waiting && (
          <Handoff
            onStay={() => {
              setHandoff(false);
            }}
          />
        )}
        {status && !waiting && (
          <>
            <div className="grid gap-1 text-center">
              <h1 className="text-2xl font-semibold tracking-tight">{t(`auth.${mode}.title`)}</h1>
              <p className="text-muted-foreground">{t(`auth.${mode}.text`)}</p>
            </div>
            <div className="grid w-full gap-3">
              <Field label={t('auth.username')}>
                <Input
                  value={username}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  autoFocus
                  onChange={(e) => {
                    setUsername(e.target.value);
                  }}
                />
              </Field>
              <PasswordField
                label={t('auth.password')}
                value={password}
                onChange={setPassword}
                autoComplete={setup ? 'new-password' : 'current-password'}
                {...(setup ? { hint: t('auth.password_hint', { min: PASSWORD_MIN_LENGTH }) } : {})}
              />
              {setup && (
                <PasswordField
                  label={t('auth.password_repeat')}
                  value={repeat}
                  onChange={setRepeat}
                  autoComplete="new-password"
                />
              )}
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={pending || !username || !password}
            >
              {pending ? t('auth.pending') : t(`auth.${mode}.submit`)}
            </Button>
          </>
        )}
        <ErrorNote error={error} />
      </form>
    </main>
  );
}

function SessionRow({ session }: { session: SessionInfo }) {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="flex flex-wrap items-center gap-3 border-t pt-3 first:border-t-0 first:pt-0">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <strong className="truncate font-medium">{session.name}</strong>
        <span className="text-sm text-muted-foreground">
          {session.current
            ? t('access.current')
            : `${t(`access.kind.${session.kind}`)}, ${t('access.last_used', {
                time: formatDateTime(session.lastUsedAt, locale),
              })}`}
        </span>
        <ErrorNote error={error} />
      </div>
      {session.current ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            // Der Core trennt danach diese Verbindung, und die Anmeldung erscheint.
            authPost('logout', {}).catch((e: unknown) => {
              setError(e instanceof Error ? e.message : String(e));
            });
          }}
        >
          <LogOut />
          {t('access.logout')}
        </Button>
      ) : (
        <ConfirmButton
          icon={X}
          showLabel
          label={t('access.revoke')}
          confirmLabel={t('access.confirm_revoke')}
          onConfirm={() => {
            jarv.request('access.revoke', { id: session.id }).catch((e: unknown) => {
              setError(e instanceof Error ? e.message : String(e));
            });
          }}
        />
      )}
    </li>
  );
}

function ChangePassword() {
  const { t } = useI18n();
  const jarv = useClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    setDone(false);
    jarv
      .request('access.changePassword', { current, next })
      .then(() => {
        setCurrent('');
        setNext('');
        setDone(true);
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
      <PasswordField
        label={t('access.current_password')}
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
      />
      <PasswordField
        label={t('access.new_password')}
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        hint={`${t('auth.password_hint', { min: PASSWORD_MIN_LENGTH })} ${t('access.change_hint')}`}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending || !current || !next}>
          {pending ? t('auth.pending') : t('access.change')}
        </Button>
        {done && (
          <span className="text-sm text-success" role="status">
            {t('access.changed')}
          </span>
        )}
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** Bereich in den Einstellungen: angemeldete Geräte und Passwort. */
export function AccessSettings() {
  const { t } = useI18n();
  const { data: sessions, error } = useRemote('access.sessions', {}, 'access');
  return (
    <>
      <Section title={t('access.sessions')} description={t('access.hint')}>
        <ErrorNote error={error} />
        <ul className="grid gap-3">
          {sessions?.map((session) => (
            <SessionRow key={session.id} session={session} />
          ))}
        </ul>
      </Section>
      <Section title={t('access.change')}>
        <ChangePassword />
      </Section>
    </>
  );
}

/** Eigener Punkt in den erweiterten Einstellungen: alles löschen und von vorn beginnen. */
export function FactoryResetSettings() {
  const { t } = useI18n();
  return (
    <Section description={t('people.reset.hint')}>
      <FactoryReset />
    </Section>
  );
}

function FactoryReset() {
  const { t } = useI18n();
  const jarv = useClient();
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  return (
    <div className="grid justify-items-start gap-2">
      {resetting ? (
        <p role="status">{t('access.resetPending')}</p>
      ) : (
        <ConfirmButton
          showLabel
          label={t('people.reset.action')}
          confirmLabel={t('people.reset.confirm')}
          onConfirm={() => {
            setResetting(true);
            setError(null);
            jarv.request('system.reset', { confirmation: 'reset' }).catch((failure: unknown) => {
              setError(failure instanceof Error ? failure.message : String(failure));
              setResetting(false);
            });
          }}
        />
      )}
      <ErrorNote error={error} />
    </div>
  );
}

export function LegacyInstallation() {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="grid h-(--free-height) place-items-center overflow-y-auto p-4">
      <section className="grid w-full max-w-lg gap-4 rounded-3xl border bg-card p-7 shadow-xl">
        <h1 className="text-xl font-semibold">{t('access.resetRequired')}</h1>
        <p>{t('access.resetRequiredHint')}</p>
        <p className="text-sm text-muted-foreground">{t('people.reset.hint')}</p>
        <FactoryReset />
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => {
            authPost('logout', {}).catch((failure: unknown) => {
              setError(failure instanceof Error ? failure.message : String(failure));
            });
          }}
        >
          <LogOut />
          {t('access.logout')}
        </Button>
        <ErrorNote error={error} />
      </section>
    </main>
  );
}

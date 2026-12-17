import {
  PASSWORD_MIN_LENGTH,
  type AuthStatus,
  type LoginRequest,
  type SessionInfo,
} from '@jarvos/schema';
import { useEffect, useId, useState, type SubmitEvent } from 'react';
import { Card, ConfirmButton, ErrorNote } from './components.js';
import { Creature } from './creature/Creature.js';
import { formatDateTime } from './format.js';
import { useI18n } from './i18n.js';
import { useClient, useRemote } from './jarv.js';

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
function PasswordField({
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
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="password"
        value={value}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
      {hint && (
        <span id={`${id}-hint`} className="muted small">
          {hint}
        </span>
      )}
    </div>
  );
}

/**
 * Erster Start: Passwort festlegen. Danach: anmelden. Nach Erfolg setzt der Core das
 * Sitzungs-Cookie, und der Client verbindet sich neu.
 */
export function AuthScreen() {
  const { t } = useI18n();
  const jarv = useClient();
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetch('/auth/status')
      .then((response) => response.json() as Promise<AuthStatus>)
      .then((result) => {
        if (!current) return;
        // Schon angemeldet, etwa in einem anderen Tab: einfach neu verbinden.
        if (result.authenticated) jarv.reconnect();
        else setStatus(result);
      })
      .catch(() => {
        if (current) setError(t('auth.unreachable'));
      });
    return () => {
      current = false;
    };
  }, [jarv, t]);

  const setup = status?.configured === false;
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (setup && password !== repeat) {
      setError(t('auth.mismatch'));
      return;
    }
    setPending(true);
    setError(null);
    authPost(setup ? 'setup' : 'login', { password } satisfies LoginRequest)
      .then(() => {
        jarv.reconnect();
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setPending(false);
      });
  };

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <Creature size={120} mood={pending ? 'thinking' : 'awake'} />
        {status && (
          <>
            <h1>{t(setup ? 'auth.setup.title' : 'auth.login.title')}</h1>
            <p className="muted">{t(setup ? 'auth.setup.text' : 'auth.login.text')}</p>
            <PasswordField
              label={t('auth.password')}
              value={password}
              onChange={setPassword}
              autoComplete={setup ? 'new-password' : 'current-password'}
              autoFocus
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
            <button type="submit" className="button primary" disabled={pending || !password}>
              {pending ? t('auth.pending') : t(setup ? 'auth.setup.submit' : 'auth.login.submit')}
            </button>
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
    <li className="session">
      <div>
        <strong>{session.name}</strong>
        <span className="muted small">
          {session.current
            ? t('access.current')
            : `${t(`access.kind.${session.kind}`)} · ${t('access.last_used', {
                time: formatDateTime(session.lastUsedAt, locale),
              })}`}
        </span>
        <ErrorNote error={error} />
      </div>
      {session.current ? (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            // Der Core trennt danach diese Verbindung, und die Anmeldung erscheint.
            authPost('logout', {}).catch((e: unknown) => {
              setError(e instanceof Error ? e.message : String(e));
            });
          }}
        >
          {t('access.logout')}
        </button>
      ) : (
        <ConfirmButton
          icon="close"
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
    <form className="change-password" onSubmit={submit}>
      <h3>{t('access.change')}</h3>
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
      <div className="actions">
        <button type="submit" className="button secondary" disabled={pending || !current || !next}>
          {pending ? t('auth.pending') : t('access.change')}
        </button>
        {done && (
          <span className="muted small" role="status">
            {t('access.changed')}
          </span>
        )}
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** Karte in den Einstellungen: angemeldete Geräte und Passwort. */
export function AccessSettings() {
  const { t } = useI18n();
  const { data: sessions, error } = useRemote('access.sessions', {}, 'access');
  return (
    <Card className="access-settings">
      <h2>{t('access.title')}</h2>
      <p className="muted">{t('access.hint')}</p>
      <h3>{t('access.sessions')}</h3>
      <ErrorNote error={error} />
      <ul className="sessions">
        {sessions?.map((session) => (
          <SessionRow key={session.id} session={session} />
        ))}
      </ul>
      <ChangePassword />
    </Card>
  );
}

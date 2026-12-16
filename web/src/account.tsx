import type { AccountState, AccountStatus } from '@jarvos/schema';
import { useState, type SubmitEvent } from 'react';
import { ConfirmButton, CopyButton, ErrorNote } from './components.js';
import { formatDateTime } from './format.js';
import { useI18n } from './i18n.js';
import { Icon } from './icons.js';
import { useClient, useJarvState, useRemote } from './jarv.js';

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
  return <span className={`status-pill ${state}`}>{t(`account.state.${state}`)}</span>;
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
    <form className="connect-form" onSubmit={submit}>
      <ol className="steps">
        <li>
          {t('account.step1')}
          <span className="command">
            <code>{SETUP_COMMAND}</code>
            <CopyButton text={SETUP_COMMAND} label={t('common.copy')} />
          </span>
        </li>
        <li>{t('account.step2')}</li>
      </ol>
      <div className="token-row">
        <label className="token-field">
          <span className="visually-hidden">{t('account.token')}</span>
          <input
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
          <button
            type="button"
            className="icon-button"
            aria-label={visible ? t('account.hide') : t('account.show')}
            title={visible ? t('account.hide') : t('account.show')}
            aria-pressed={visible}
            onClick={() => {
              setVisible((v) => !v);
            }}
          >
            <Icon name="eye" size={18} />
          </button>
        </label>
        <button
          type="submit"
          className="button primary"
          disabled={pending || !token.trim() || status !== 'online'}
        >
          {pending ? t('account.checking') : t('account.connect')}
        </button>
      </div>
      <p className="muted small">{t('account.privacy')}</p>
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
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setReplacing(false);
          }}
        >
          {t('common.back')}
        </button>
      </>
    );
  }

  return (
    <div className="account-details">
      <p className="muted">
        {account.source === 'env'
          ? t('account.source.env', { variable: TOKEN_ENV })
          : t('account.source.stored')}
        {account.lastOkAt && (
          <> {t('account.last_ok', { time: formatDateTime(account.lastOkAt, locale) })}</>
        )}
      </p>
      <div className="actions">
        <button
          type="button"
          className="button secondary"
          disabled={pending}
          onClick={() => {
            run('account.check');
          }}
        >
          {pending ? t('account.checking') : t('account.check')}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            setReplacing(true);
          }}
        >
          {t('account.replace')}
        </button>
        {account.source === 'stored' && (
          <ConfirmButton
            icon="close"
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

/** Karte in den Einstellungen. */
export function AccountSettings() {
  const { t } = useI18n();
  const account = useAccount();
  return (
    <section className="card" id="claude">
      <header className="card-header">
        <h2>{t('account.title')}</h2>
        {account && <AccountBadge state={account.state} />}
      </header>
      <p className="muted">{t('account.hint')}</p>
      {account?.state === 'rejected' && <p className="error">{t('account.rejected_hint')}</p>}
      {account &&
        (needsConnection(account) ? <ConnectForm /> : <ConnectedAccount account={account} />)}
    </section>
  );
}

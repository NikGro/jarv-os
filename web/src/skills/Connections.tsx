import { McpLibrary } from './McpLibrary';
import { ConnectorProvider, type ClientObject } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { ExternalLink, Plus, Zap } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { PasswordField } from '@/auth';
import { ConfirmButton } from '@/components/confirm-button';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { ProviderLogo } from '@/components/provider-logo';
import { SearchInput } from '@/components/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { useJarvState, useRemote } from '@/jarv';
import { useAction } from '@/useAction';

type Connector = ClientObject<'connector'>;

function InstantBadge() {
  const { t } = useI18n();
  return (
    <Badge variant="soft">
      <Zap aria-hidden="true" />
      {t('connectors.instant')}
    </Badge>
  );
}

function ConnectorRow({ connector }: { connector: Connector }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const { provider, account, services, state } = connector.data;
  return (
    <li className="grid min-w-0 grid-cols-1 content-start gap-2 rounded-2xl border p-4">
      <div className="flex items-center gap-2">
        <ProviderLogo provider={provider} className="size-6" />
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
          <strong className="truncate font-medium">{account}</strong>
          <span className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {t(`connectors.provider.${provider}`)}
            {' · '}
            {services.map((service) => t(`connectors.service.${service}`)).join(', ')}
          </span>
        </div>
        <Badge variant="secondary" className={state === 'failed' ? 'text-destructive' : undefined}>
          {t(`connectors.state.${state}`)}
        </Badge>
        <ConfirmButton
          label={t('connectors.remove')}
          confirmLabel={t('connectors.confirm_remove', { account })}
          onConfirm={() =>
            void attempt(() => client.request('connectors.remove', { id: connector.id }))
          }
        />
      </div>
      {state === 'connected' && services.length > 0 && <InstantBadge />}
      {state === 'failed' && connector.data.error && (
        <p className="text-sm break-words text-destructive">{connector.data.error}</p>
      )}
      <ErrorNote error={error} />
    </li>
  );
}

/** Anmeldung bei Microsoft: Die Person gibt den Code auf der Seite von Microsoft ein. */
function MicrosoftCode({ code }: { code: { userCode: string; verificationUri: string } }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
      <p>{t('connectors.microsoft.steps')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-lg bg-background px-3 py-1.5 font-mono text-base tracking-widest">
          {code.userCode}
        </code>
        <CopyButton text={code.userCode} label={t('common.copy')} />
        <Button asChild variant="secondary" size="sm">
          <a href={code.verificationUri} target="_blank" rel="noreferrer">
            <ExternalLink />
            {t('connectors.microsoft.open')}
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Verbindung zu iCloud mit Apple-ID und app-spezifischem Passwort. */
function ICloudForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    const done = await attempt(() => client.request('connectors.icloud', { username, password }));
    setBusy(false);
    if (done === undefined) return;
    onDone();
  };

  return (
    <form className="grid gap-3 rounded-xl bg-muted p-3" onSubmit={(event) => void submit(event)}>
      <p className="text-sm">
        {t('connectors.icloud.steps')}{' '}
        <a
          href="https://account.apple.com/account/manage"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {t('connectors.icloud.link')}
        </a>
      </p>
      <Field label={t('connectors.icloud.username')}>
        <Input
          type="email"
          value={username}
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => {
            setUsername(e.target.value);
          }}
        />
      </Field>
      <PasswordField
        label={t('connectors.icloud.password')}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" disabled={busy || !username || !password}>
          {busy ? t('connectors.icloud.checking') : t('connectors.connect')}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/**
 * Verbindungen zu Konten bei Google, Microsoft und iCloud: Kalender, Mail und Erinnerungen,
 * die der Agent nutzt und deren Neues der Ereignis-Wächter prüft.
 */
export function Connections({ catalog }: { catalog: boolean }) {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const { attempt, client, error } = useAction();
  const available = useRemote('connectors.available', {}, null);
  const [microsoft, setMicrosoft] = useState<{ userCode: string; verificationUri: string } | null>(
    null,
  );
  const [icloud, setICloud] = useState(false);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const connectors = objectsOfKind(objects, 'connector').sort((a, b) =>
    a.data.account.localeCompare(b.data.account),
  );
  // Ist das Microsoft-Konto da, braucht es den Code nicht mehr.
  const [count, setCount] = useState(connectors.length);
  if (count !== connectors.length) {
    setCount(connectors.length);
    setMicrosoft(null);
  }

  const connect = (provider: ConnectorProvider) => {
    if (provider === 'icloud') {
      setICloud(true);
      return;
    }
    if (provider === 'microsoft') {
      void attempt(async () => {
        setMicrosoft(await client.request('connectors.microsoft', {}));
      });
      return;
    }
    // Das Fenster öffnet sich sofort beim Klick, sonst hält der Browser es auf.
    const popup = window.open('', '_blank', 'popup,width=520,height=680');
    void attempt(async () => {
      try {
        const { url } = await client.request('connectors.google', {
          origin: window.location.origin,
        });
        if (popup) popup.location.href = url;
        else window.location.href = url;
      } catch (e) {
        popup?.close();
        throw e;
      }
    });
  };

  const missing = ConnectorProvider.options.filter(
    (provider) => available.data?.[provider] === false,
  );
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  const visibleConnectors = connectors.filter(({ data: { account, provider, services } }) =>
    matches(
      [
        account,
        t(`connectors.provider.${provider}`),
        ...services.map((service) => t(`connectors.service.${service}`)),
      ].join(' '),
    ),
  );
  const visibleProviders = ConnectorProvider.options.filter((provider) =>
    matches([t(`connectors.provider.${provider}`), t(`connectors.about.${provider}`)].join(' ')),
  );
  return (
    <>
      {catalog && <h2 className="font-semibold">{t('mcp.builtin')}</h2>}
      <SearchInput
        value={query}
        placeholder={t('tools.search')}
        aria-label={t('tools.search')}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      {needle && (catalog ? visibleProviders.length : visibleConnectors.length) === 0 && (
        <p className="text-sm text-muted-foreground">{t('common.no_results')}</p>
      )}

      {!catalog && connectors.length > 0 && (
        <ul className="grid auto-rows-fr gap-3 lg:grid-cols-2">
          {visibleConnectors.map((connector) => (
            <ConnectorRow key={connector.id} connector={connector} />
          ))}
        </ul>
      )}
      {catalog && (
        <>
          <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleProviders.map((provider) => {
              const enabled = available.data?.[provider];
              return (
                <article
                  key={provider}
                  className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4"
                >
                  <div className="flex items-center gap-3">
                    <ProviderLogo provider={provider} className="size-7 shrink-0" />
                    <h3 className="font-semibold">{t(`connectors.provider.${provider}`)}</h3>
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t(`connectors.about.${provider}`)}
                  </p>
                  <InstantBadge />
                  <div className="mt-auto flex flex-col gap-2">
                    {enabled === false && (
                      <span className="text-xs text-muted-foreground">
                        {t('connectors.registration')}
                      </span>
                    )}
                    <Button
                      type="button"
                      className="w-full border"
                      variant="secondary"
                      disabled={!enabled}
                      aria-label={t('connectors.addProvider', {
                        provider: t(`connectors.provider.${provider}`),
                      })}
                      onClick={() => {
                        connect(provider);
                      }}
                    >
                      <Plus aria-hidden="true" />
                      {t('connectors.add')}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
          {microsoft && <MicrosoftCode code={microsoft} />}
          {icloud && (
            <ICloudForm
              onDone={() => {
                setICloud(false);
              }}
            />
          )}
          {missing.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('connectors.setup', {
                providers: missing
                  .map((provider) => t(`connectors.provider.${provider}`))
                  .join(', '),
              })}{' '}
              <a
                href="https://github.com/NikGro/jarv-os#readme"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                {t('connectors.instructions')}
              </a>
            </p>
          )}
          <ErrorNote error={error ?? available.error} />
        </>
      )}
      <McpLibrary catalog={catalog} needle={needle} alone={!catalog && connectors.length === 0} />
    </>
  );
}

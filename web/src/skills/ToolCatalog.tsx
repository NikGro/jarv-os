import { ConnectorProvider, type McpInput, type RpcResults } from '@jarvos/schema';
import { Check, ExternalLink, LoaderCircle, Plug, Plus, Zap } from 'lucide-react';
import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react';
import { PasswordField } from '@/auth';
import { CopyButton } from '@/components/copy-button';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { IconButton } from '@/components/icon-button';
import { EmptyState } from '@/components/page';
import { ProviderLogo } from '@/components/provider-logo';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { navigate } from '@/router';
import { useAdvancedMode } from '@/settings';
import { useAction } from '@/useAction';

/** So lange wartet die Suche nach dem letzten Zeichen, bevor sie die MCP-Registry fragt. */
const SEARCH_DELAY = 300;

type McpAdded = RpcResults['mcp.add'];

/** Fügt einen MCP-Server hinzu. Verlangt er eine Anmeldung, kommt deren Adresse zurück. */
function useAddMcp() {
  const { attempt, client, error } = useAction();
  const [busy, setBusy] = useState(false);
  const add = async (input: McpInput): Promise<McpAdded | undefined> => {
    setBusy(true);
    const secure =
      location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
    const result = await attempt(() =>
      client.request('mcp.add', { ...input, ...(secure ? { origin: location.origin } : {}) }),
    );
    setBusy(false);
    return result;
  };
  return { add, busy, error };
}

function OAuthButton({ url }: { url: string }) {
  const { t } = useI18n();
  return (
    <Button asChild variant="secondary" size="sm" className="w-fit">
      <a href={url} target="_blank" rel="noopener noreferrer">
        <ExternalLink />
        {t('mcp.oauth', { host: new URL(url).hostname })}
      </a>
    </Button>
  );
}

/** Eine Karte des Katalogs; was beim Hinzufügen noch zu tun ist, steht über dem Knopf. */
function CatalogCard({
  logo,
  title,
  description,
  address,
  instant = false,
  action,
  children,
}: {
  logo: ReactNode;
  title: string;
  description: string;
  /** Rechner, mit dem sich Jarv verbindet. */
  address?: string;
  instant?: boolean;
  action: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4">
      <h3 className="flex min-w-0 items-center gap-3 font-semibold">
        {logo}
        <span className="min-w-0 wrap-anywhere">{title}</span>
        {instant && (
          <span role="img" aria-label={t('connectors.instant')} title={t('connectors.instant')}>
            <Zap className="size-3.5 text-primary" aria-hidden="true" />
          </span>
        )}
      </h3>
      <p className="text-sm leading-relaxed wrap-anywhere text-muted-foreground">{description}</p>
      {address && <p className="truncate text-xs text-muted-foreground">{address}</p>}
      {children}
      <div className="mt-auto grid">{action}</div>
    </li>
  );
}

function AddButton({
  name,
  disabled,
  onClick,
}: {
  name: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="secondary"
      className="border"
      disabled={disabled}
      aria-label={t('connectors.addNamed', { name })}
      onClick={onClick}
    >
      <Plus aria-hidden="true" />
      {t('connectors.add')}
    </Button>
  );
}

/** Eine Kategorie des Katalogs: ihr Name als Trenner, darunter ihre Karten. */
function Category({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-3">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const CARDS = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3';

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

function ProviderCard({
  provider,
  enabled,
}: {
  provider: ConnectorProvider;
  /** `false`: Es fehlt die App-Registrierung; `undefined`: noch nicht bekannt. */
  enabled: boolean | undefined;
}) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [microsoft, setMicrosoft] = useState<RpcResults['connectors.microsoft'] | null>(null);
  const [icloud, setICloud] = useState(false);
  const name = t(`connectors.provider.${provider}`);

  const connect = () => {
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

  return (
    <CatalogCard
      logo={<ProviderLogo provider={provider} className="size-7 shrink-0" />}
      title={name}
      description={t(`connectors.about.${provider}`)}
      instant
      action={<AddButton name={name} disabled={!enabled} onClick={connect} />}
    >
      {enabled === false && (
        <p className="text-xs text-muted-foreground">
          {t('connectors.registration')}{' '}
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
      {microsoft && <MicrosoftCode code={microsoft} />}
      {icloud && (
        <ICloudForm
          onDone={() => {
            setICloud(false);
          }}
        />
      )}
      <ErrorNote error={error} />
    </CatalogCard>
  );
}

function McpCatalogCard({ entry }: { entry: RpcResults['mcp.catalog'][number] }) {
  const { t } = useI18n();
  const { add, busy, error } = useAddMcp();
  const [result, setResult] = useState<McpAdded>();
  const { name, description, endpoint } = entry;
  return (
    <CatalogCard
      logo={<Plug className="size-7 shrink-0 p-0.5 text-primary" aria-hidden="true" />}
      title={name}
      description={description}
      address={new URL(endpoint).hostname}
      action={
        result === null ? (
          <p
            role="status"
            className="flex h-10 items-center justify-center gap-2 text-sm font-medium text-primary"
          >
            <Check className="size-4" aria-hidden="true" />
            {t('mcp.connected')}
          </p>
        ) : (
          <AddButton
            name={name}
            disabled={busy}
            onClick={() =>
              void add({ name, endpoint, local: false, vault: '' }).then((added) => {
                setResult(added);
              })
            }
          />
        )
      }
    >
      {result && <OAuthButton url={result.url} />}
      <ErrorNote error={error} />
    </CatalogCard>
  );
}

/** Alles, was sich verbinden lässt: eingebaute Anbieter und MCP-Server in einer Liste mit einer Suche. */
export function ToolCatalog() {
  const { t } = useI18n();
  const advanced = useAdvancedMode();
  const available = useRemote('connectors.available', {}, null);
  const [query, setQuery] = useState('');
  const [remoteQuery, setRemoteQuery] = useState('');
  const needle = query.trim();
  useEffect(() => {
    const timer = setTimeout(() => {
      setRemoteQuery(needle);
    }, SEARCH_DELAY);
    return () => {
      clearTimeout(timer);
    };
  }, [needle]);
  const servers = useRemote('mcp.catalog', { query: remoteQuery }, null);
  const loading = !servers.error && (!servers.data || remoteQuery !== needle);
  const providers = ConnectorProvider.options.filter((provider) =>
    `${t(`connectors.provider.${provider}`)} ${t(`connectors.about.${provider}`)}`
      .toLocaleLowerCase()
      .includes(needle.toLocaleLowerCase()),
  );
  const found = servers.data ?? [];

  return (
    <>
      <div className="flex items-center gap-2">
        <SearchInput
          value={query}
          maxLength={100}
          placeholder={t('tools.search')}
          aria-label={t('tools.search')}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        {advanced && (
          <IconButton
            icon={Plus}
            variant="default"
            className="text-primary-foreground hover:text-primary-foreground"
            label={t('mcp.custom')}
            onClick={() => {
              navigate('skills', 'tools/custom');
            }}
          />
        )}
      </div>
      <ErrorNote error={available.error} />
      {!loading && !servers.error && providers.length + found.length === 0 ? (
        <EmptyState>{t('common.no_results')}</EmptyState>
      ) : (
        <>
          {providers.length > 0 && (
            <Category title={t('mcp.builtin')}>
              <ul className={CARDS}>
                {providers.map((provider) => (
                  <ProviderCard
                    key={provider}
                    provider={provider}
                    enabled={available.data?.[provider]}
                  />
                ))}
              </ul>
            </Category>
          )}
          {(loading || servers.error || found.length > 0) && (
            <Category title={t('mcp.title')}>
              {loading ? (
                <LoaderCircle
                  role="status"
                  aria-label={t('common.loading')}
                  className="m-6 size-6 justify-self-center text-primary motion-safe:animate-spin"
                />
              ) : servers.error ? (
                <ErrorNote error={servers.error} />
              ) : (
                <ul className={CARDS}>
                  {found.map((entry) => (
                    <McpCatalogCard key={entry.endpoint} entry={entry} />
                  ))}
                </ul>
              )}
            </Category>
          )}
        </>
      )}
    </>
  );
}

/** Einen MCP-Server von Hand eintragen, per Adresse oder als Befehl im Arbeitsplatz. */
export function CustomMcp() {
  const { t } = useI18n();
  const { add, busy, error } = useAddMcp();
  const [local, setLocal] = useState(false);
  const [url, setUrl] = useState('');

  const submit = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    const value = (name: string) => {
      const entry = data.get(name);
      return typeof entry === 'string' ? entry : '';
    };
    const result = await add({
      name: value('name'),
      endpoint: value('endpoint'),
      vault: value('vault'),
      local,
    });
    if (result === null) navigate('skills', 'tools');
    else if (result) setUrl(result.url);
  };

  return (
    <form
      className="grid max-w-xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
    >
      <p className="text-sm text-muted-foreground">{t('mcp.warning')}</p>
      <Field label={t('mcp.name')}>
        <Input name="name" required maxLength={120} />
      </Field>
      <label className="flex items-center justify-between gap-3">
        {t('mcp.local')}
        <Switch checked={local} onCheckedChange={setLocal} />
      </label>
      <Field label={t(local ? 'mcp.command' : 'mcp.address')}>
        <Input
          key={String(local)}
          name="endpoint"
          required
          maxLength={1500}
          type={local ? 'text' : 'url'}
          autoCapitalize="none"
          spellCheck={false}
          placeholder={local ? 'npx …' : 'https://…/mcp'}
        />
      </Field>
      {!local && (
        <Field label={t('mcp.vault')}>
          <Input name="vault" maxLength={120} />
        </Field>
      )}
      <ErrorNote error={error} />
      {url ? (
        <OAuthButton url={url} />
      ) : (
        <Button type="submit" className="w-fit" disabled={busy}>
          {t('connectors.add')}
        </Button>
      )}
    </form>
  );
}

import { useState } from 'react';
import { Plug, Plus, Zap } from 'lucide-react';
import type { McpInput } from '@jarvos/schema';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorNote } from '@/components/error-note';
import { ConfirmButton } from '@/components/confirm-button';
import { EmptyState } from '@/components/page';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useRemote } from '@/jarv';
import { useAction } from '@/useAction';
import { useAdvancedMode } from '@/settings';
import { useI18n } from '@/i18n';

function McpCatalog({ add, busy }: { add: (input: McpInput) => void; busy: boolean }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const entries = useRemote('mcp.catalog', { query }, null);
  const advanced = useAdvancedMode();
  const [local, setLocal] = useState(false);
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold">MCP</h2>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery((e.currentTarget.elements.namedItem('search') as HTMLInputElement).value.trim());
        }}
      >
        <Input name="search" maxLength={100} placeholder="MCP Registry" aria-label="MCP Registry" />
        <Button variant="secondary">{t('mcp.search')}</Button>
      </form>
      <ErrorNote error={entries.error} />
      {!entries.error && !entries.data && <p role="status">{t('common.loading')}</p>}
      {entries.data?.length === 0 && <p>{t('common.no_results')}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {entries.data?.map((e) => (
          <article
            key={e.endpoint}
            className="flex min-w-0 flex-col gap-2 rounded-2xl border bg-card p-4 wrap-anywhere"
          >
            <h3 className="font-medium">{e.name}</h3>
            <p className="text-sm text-muted-foreground">{e.description}</p>
            <p className="mt-auto text-xs text-muted-foreground">{e.endpoint}</p>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                add({ name: e.name, endpoint: e.endpoint, local: false, vault: '' });
              }}
            >
              <Plus />
              {t('connectors.add')}
            </Button>
          </article>
        ))}
      </div>
      {advanced && (
        <details className="order-first rounded-2xl border bg-card p-4">
          <summary className="cursor-pointer font-medium">{t('mcp.custom')}</summary>
          <form
            className="mt-3 grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const value = (name: string) =>
                (e.currentTarget.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '';
              add({
                name: value('name'),
                endpoint: value('endpoint'),
                vault: value('vault'),
                local,
              });
            }}
          >
            <p className="text-sm text-muted-foreground">{t('mcp.warning')}</p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={local}
                onChange={(e) => {
                  setLocal(e.target.checked);
                }}
              />
              {t('mcp.local')}
            </label>
            <Input name="name" required maxLength={120} placeholder="Name" aria-label="Name" />
            <Input
              key={String(local)}
              name="endpoint"
              required
              maxLength={1500}
              type={local ? 'text' : 'url'}
              placeholder={local ? 'npx …' : 'https://…/mcp'}
              aria-label={local ? t('mcp.local') : 'HTTPS'}
            />
            {!local && (
              <Input
                name="vault"
                maxLength={120}
                placeholder={t('mcp.vault')}
                aria-label={t('mcp.vault')}
              />
            )}
            <Button disabled={busy}>{t('connectors.add')}</Button>
          </form>
        </details>
      )}
    </section>
  );
}

/** Die verbundenen MCP-Server oder, im Katalog, die Auswahl zum Hinzufügen. */
export function McpLibrary({
  catalog,
  needle,
  alone,
}: {
  catalog: boolean;
  needle: string;
  /** Außer den MCP-Servern steht nichts auf der Seite. */
  alone: boolean;
}) {
  const { t } = useI18n();
  const list = useRemote('mcp.list', {}, null);
  const { client, attempt, error } = useAction();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState('');
  const [url, setUrl] = useState('');
  const run = async (call: () => Promise<null | { url: string }>, name = '') => {
    setBusy(true);
    setAdded('');
    const result = await attempt(call);
    setUrl(result?.url ?? '');
    if (result === null) setAdded(name);
    setBusy(false);
    list.reload();
  };
  const rows = list.data?.filter((e) => e.name.toLowerCase().includes(needle));
  return (
    <>
      <ErrorNote error={error ?? list.error} />
      {url && (
        <Button asChild>
          <a href={url} target="_blank" rel="noopener noreferrer">
            OAuth · {new URL(url).hostname}
          </a>
        </Button>
      )}
      {added && (
        <p role="status">
          {added} · {t('mcp.connected')}
        </p>
      )}
      {alone && list.data?.length === 0 && <EmptyState>{t('connectors.empty')}</EmptyState>}
      {catalog ? (
        <McpCatalog
          busy={busy}
          add={(input) =>
            void run(
              () =>
                client.request('mcp.add', {
                  ...input,
                  ...(location.protocol === 'https:' ||
                  ['localhost', '127.0.0.1'].includes(location.hostname)
                    ? { origin: location.origin }
                    : {}),
                }),
              input.name,
            )
          }
        />
      ) : (
        !!rows?.length && (
          <ul className="grid auto-rows-fr gap-3 lg:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id} className="grid content-start gap-2 rounded-2xl border p-4">
                <div className="flex items-center gap-2">
                  <Plug className="size-6 shrink-0 p-0.5 text-primary" aria-hidden="true" />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <strong className="truncate font-medium">{row.name}</strong>
                    <span
                      className={cn(
                        'text-sm text-muted-foreground',
                        row.state === 'failed' && 'text-destructive',
                      )}
                    >
                      {t(`mcp.${row.state}`)}
                    </span>
                  </div>
                  <Switch
                    checked={row.state !== 'off'}
                    disabled={busy}
                    aria-label={row.name}
                    onCheckedChange={(on) =>
                      void run(() =>
                        client.request('mcp.change', {
                          id: row.id,
                          action: on ? 'enable' : 'disable',
                        }),
                      )
                    }
                  />
                  <ConfirmButton
                    label={t('mcp.delete')}
                    confirmLabel={t('mcp.confirm')}
                    onConfirm={() =>
                      void run(() => client.request('mcp.change', { id: row.id, action: 'delete' }))
                    }
                  />
                </div>
                <Badge variant="soft">
                  {row.instant && <Zap aria-hidden="true" />}
                  {t(row.instant ? 'connectors.instant' : 'mcp.badge')}
                </Badge>
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}

import type { JarvObject, RpcResults } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { Plug } from 'lucide-react';
import { useState } from 'react';
import { ConfirmButton } from '@/components/confirm-button';
import { ErrorNote } from '@/components/error-note';
import { EmptyState } from '@/components/page';
import { ProviderLogo } from '@/components/provider-logo';
import { SearchInput } from '@/components/search-input';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { useJarvState, useRemote } from '@/jarv';
import { ConnectionCard } from '@/skills/ConnectionCard';
import { useAction } from '@/useAction';

type Connector = JarvObject<'connector'>;

function ConnectorRow({ connector }: { connector: Connector }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const { provider, account, services, state } = connector.data;
  return (
    <ConnectionCard
      logo={<ProviderLogo provider={provider} className="size-7 shrink-0" />}
      title={t(`connectors.provider.${provider}`)}
      details={[account, services.map((service) => t(`connectors.service.${service}`)).join(', ')]}
      instant={state === 'connected' && services.length > 0}
      problem={error ?? (state === 'failed' ? (connector.data.error ?? t('mcp.failed')) : null)}
    >
      <ConfirmButton
        label={t('connectors.remove')}
        onConfirm={() =>
          void attempt(() => client.request('connectors.remove', { id: connector.id }))
        }
      />
    </ConnectionCard>
  );
}

function McpCard({
  server,
  onChange,
}: {
  server: RpcResults['mcp.list'][number];
  onChange: () => void;
}) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const [busy, setBusy] = useState(false);
  const change = async (action: 'enable' | 'disable' | 'delete') => {
    setBusy(true);
    await attempt(() => client.request('mcp.change', { id: server.id, action }));
    setBusy(false);
    onChange();
  };
  const failed = server.state === 'failed';
  return (
    <ConnectionCard
      logo={<Plug className="size-7 shrink-0 p-0.5 text-primary" aria-hidden="true" />}
      title={server.name}
      details={failed ? [] : [t(`mcp.${server.state}`)]}
      instant={server.instant}
      problem={error ?? (failed ? t('mcp.failed') : null)}
    >
      <Switch
        checked={server.state !== 'off'}
        disabled={busy}
        aria-label={server.name}
        onCheckedChange={(on) => void change(on ? 'enable' : 'disable')}
      />
      <ConfirmButton label={t('mcp.delete')} onConfirm={() => void change('delete')} />
    </ConnectionCard>
  );
}

/**
 * Was verbunden ist: Konten bei Google, Microsoft und iCloud, die der Agent nutzt und deren
 * Neues der Herzschlag prüft, und MCP-Server.
 */
export function Connections() {
  const { t } = useI18n();
  const { objects } = useJarvState();
  const servers = useRemote('mcp.list', {}, null);
  const [query, setQuery] = useState('');
  const connectors = objectsOfKind(objects, 'connector').sort((a, b) =>
    a.data.account.localeCompare(b.data.account),
  );
  if (connectors.length === 0 && servers.data?.length === 0)
    return <EmptyState>{t('connectors.empty')}</EmptyState>;

  const needle = query.trim().toLocaleLowerCase();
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
  const visibleServers = (servers.data ?? []).filter((server) => matches(server.name));
  return (
    <>
      <SearchInput
        value={query}
        placeholder={t('tools.search')}
        aria-label={t('tools.search')}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      <ErrorNote error={servers.error} />
      {needle && visibleConnectors.length + visibleServers.length === 0 && (
        <EmptyState>{t('common.no_results')}</EmptyState>
      )}
      <ul className="grid auto-rows-fr gap-3 lg:grid-cols-2">
        {visibleConnectors.map((connector) => (
          <ConnectorRow key={connector.id} connector={connector} />
        ))}
        {visibleServers.map((server) => (
          <McpCard key={server.id} server={server} onChange={servers.reload} />
        ))}
      </ul>
    </>
  );
}

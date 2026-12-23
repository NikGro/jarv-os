import type { CommandRecord, PackageHit } from '@jarvos/schema';
import { Check, Download, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/error-note';
import { EmptyState } from '@/components/page';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { routeHref } from '@/router';
import { useAction } from '@/useAction';
import { useDelayed } from '@/useDelayed';

/** Der jüngste Versuch, dieses Paket zu installieren, aus dem Verlauf des Terminals. */
const lastInstall = (history: readonly CommandRecord[], name: string) =>
  history.findLast(({ command }) => command.endsWith(`apt-get install -y ${name}`));

function PackageRow({ hit, history }: { hit: PackageHit; history: readonly CommandRecord[] }) {
  const { t } = useI18n();
  const { attempt, client, error } = useAction();
  const { name, summary, installed } = hit;
  const last = lastInstall(history, name);
  const running = last?.result === null;
  const failed = !installed && last?.result && last.result.exitCode !== 0;
  return (
    <li className="grid gap-2 py-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-medium wrap-anywhere">{name}</h3>
          <p className="text-sm wrap-anywhere text-muted-foreground">{summary}</p>
        </div>
        {installed ? (
          <span className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
            <Check className="size-4" aria-hidden="true" />
            {t('programs.done')}
          </span>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            disabled={running}
            aria-label={t('programs.install.named', { name })}
            onClick={() => void attempt(() => client.request('programs.install', { name }))}
          >
            {running ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {t(running ? 'programs.installing' : 'programs.install')}
          </Button>
        )}
      </div>
      {failed && (
        <a href={routeHref('workspace', 'terminal')} className="text-sm text-destructive underline">
          {t('programs.failed')}
        </a>
      )}
      <ErrorNote error={error} />
    </li>
  );
}

function PackageResults({ query }: { query: string }) {
  const { t } = useI18n();
  const hits = useRemote('programs.search', { query }, 'workspace');
  const history = useRemote('workspace.history', {}, 'commands');
  if (hits.error) return <ErrorNote error={hits.error} />;
  if (!hits.data)
    return (
      <LoaderCircle
        role="status"
        aria-label={t('common.loading')}
        className="m-6 size-6 justify-self-center text-primary motion-safe:animate-spin"
      />
    );
  if (hits.data.length === 0) return <EmptyState>{t('common.no_results')}</EmptyState>;
  return (
    <ul className="divide-y">
      {hits.data.map((hit) => (
        <PackageRow key={hit.name} hit={hit} history={history.data ?? []} />
      ))}
    </ul>
  );
}

/** Was sich dazuholen lässt: Systemwerkzeuge von Jarv-OS und Pakete aus den Debian-Quellen. */
export function ProgramCatalog() {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const needle = useDelayed(query.trim());
  return (
    <>
      <section className="grid gap-3">
        <h2 className="font-semibold">{t('programs.system')}</h2>
        <div className="grid gap-1 rounded-2xl border border-dashed p-4">
          <h3 className="font-medium">{t('programs.example')}</h3>
          <p className="text-sm text-muted-foreground">{t('programs.example.text')}</p>
        </div>
      </section>
      <section className="grid grid-cols-1 gap-3">
        <h2 className="font-semibold">{t('programs.packages')}</h2>
        <SearchInput
          value={query}
          maxLength={100}
          placeholder={t('programs.search')}
          aria-label={t('programs.search')}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        {needle.length < 2 ? (
          <p className="text-sm text-muted-foreground">{t('programs.packages.hint')}</p>
        ) : (
          <PackageResults query={needle} />
        )}
      </section>
    </>
  );
}

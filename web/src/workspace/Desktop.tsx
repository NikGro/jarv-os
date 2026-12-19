import { Globe, MonitorSmartphone } from 'lucide-react';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';

/**
 * Was der Browser im Arbeitsplatz gerade zeigt: Adresse, Titel und das letzte
 * Bildschirmfoto. Nur zum Zuschauen; gesteuert wird der Browser vom Agenten.
 */
export function Desktop({ creatureName }: { creatureName: string }) {
  const { t, locale } = useI18n();
  const browser = useRemote('workspace.browser', {}, 'browser');
  const view = browser.data;

  if (browser.error) return <p className="text-destructive">{browser.error}</p>;
  if (!view)
    return (
      <div className="grid h-[max(280px,calc(100dvh-22rem))] place-items-center rounded-2xl border border-dashed p-6 text-center md:h-[max(360px,calc(100dvh-17rem))]">
        <div className="grid max-w-sm justify-items-center gap-3 text-muted-foreground">
          <MonitorSmartphone className="size-8" aria-hidden="true" />
          <p>{t('workspace.desktop.empty', { name: creatureName })}</p>
        </div>
      </div>
    );

  return (
    <figure className="overflow-hidden rounded-2xl border bg-background">
      <figcaption className="flex min-w-0 items-center gap-2 border-b px-3 py-2 text-sm">
        <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate" title={view.url}>
          <span className="font-medium">{view.title || view.url}</span>
          {view.title && <span className="ml-2 text-muted-foreground">{view.url}</span>}
        </span>
        <time dateTime={view.at} className="shrink-0 text-xs text-muted-foreground">
          {formatTime(view.at, locale)}
        </time>
      </figcaption>
      <img
        src={`data:image/jpeg;base64,${view.screenshot}`}
        alt={t('workspace.desktop.screenshot', { title: view.title || view.url })}
        className="aspect-[8/5] w-full object-cover object-top"
      />
    </figure>
  );
}

import { Globe } from 'lucide-react';
import { useState } from 'react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { Frame, FrameHeader } from '@/workspace/Frame';

/**
 * Was der Browser im Arbeitsplatz gerade zeigt: Adresse, Titel und das letzte
 * Bildschirmfoto. Nur zum Zuschauen; gesteuert wird der Browser vom Agenten.
 */
export function Desktop({ creatureName }: { creatureName: string }) {
  const { t, locale } = useI18n();
  const browser = useRemote('workspace.browser', {}, 'browser');
  const [large, setLarge] = useState(false);
  const view = browser.data;

  if (browser.error) return <p className="text-destructive">{browser.error}</p>;
  if (view === undefined) return null;
  if (view === null)
    return (
      <Frame>
        <FrameHeader>
          <span className="px-1 text-sm text-muted-foreground">{t('workspace.desktop.idle')}</span>
        </FrameHeader>
        <p className="p-6 text-center text-sm text-muted-foreground">
          {t('workspace.desktop.empty', { name: creatureName })}
        </p>
      </Frame>
    );

  const title = view.title || view.url;
  const image = (
    <img
      src={`data:image/jpeg;base64,${view.screenshot}`}
      alt={t('workspace.desktop.screenshot', { title })}
      className="w-full"
    />
  );
  return (
    <Frame>
      <FrameHeader>
        <Globe className="mx-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-sm" title={view.url}>
          <span className="font-medium">{title}</span>
          {view.title && <span className="ml-2 text-muted-foreground">{view.url}</span>}
        </span>
        <time dateTime={view.at} className="shrink-0 px-1 text-xs text-muted-foreground">
          {formatTime(view.at, locale)}
        </time>
      </FrameHeader>
      <button
        type="button"
        className="aspect-[8/5] w-full cursor-zoom-in overflow-hidden outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        aria-label={t('workspace.desktop.enlarge')}
        onClick={() => {
          setLarge(true);
        }}
      >
        {image}
      </button>
      <Sheet open={large} onOpenChange={setLarge}>
        <SheetContent title={title} closeLabel={t('common.close')}>
          {/* Auf dem Handy breiter als der Bildschirm, damit Text lesbar ist; seitlich schieben. */}
          <div className="overflow-x-auto rounded-2xl border">
            <div className="min-w-[56rem]">{image}</div>
          </div>
        </SheetContent>
      </Sheet>
    </Frame>
  );
}

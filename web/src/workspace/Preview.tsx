import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/page';
import { IconButton } from '@/components/icon-button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { downloadHref } from '@/workspace/paths';

function Loading() {
  const { t } = useI18n();
  return (
    <LoaderCircle
      role="status"
      aria-label={t('common.loading')}
      className="m-10 size-6 justify-self-center text-primary motion-safe:animate-spin"
    />
  );
}

/** Ein Bild aus dem Arbeitsplatz. */
export function ImagePreview({ path, type }: { path: string; type: string }) {
  const { t } = useI18n();
  const [image, setImage] = useState<string | null>();
  useEffect(() => {
    const abort = new AbortController();
    let url: string | undefined;
    // Die Adresse zum Herunterladen liefert keinen Bildtyp; ohne ihn zeigt der Browser kein SVG.
    fetch(downloadHref(path), { signal: abort.signal })
      .then((response) => {
        if (!response.ok) throw new Error(response.statusText);
        return response.arrayBuffer();
      })
      .then((data) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(new Blob([data], { type }));
        setImage(url);
      })
      .catch(() => {
        if (!abort.signal.aborted) setImage(null);
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, type]);

  if (image === undefined) return <Loading />;
  if (image === null) return <EmptyState>{t('workspace.files.preview_failed')}</EmptyState>;
  return (
    <img
      src={image}
      alt={path}
      className="max-h-[70dvh] max-w-full justify-self-center object-contain p-4"
      onError={() => {
        setImage(null);
      }}
    />
  );
}

/** Ein PDF, Seite für Seite. */
export function PdfPreview({ path }: { path: string }) {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const pdf = useRemote('workspace.pdf', { path, page }, null);
  // Beim Blättern bleibt die Zahl der Seiten stehen, bis die nächste da ist.
  const [pages, setPages] = useState(0);
  if (pdf.data && pdf.data.pages !== pages) setPages(pdf.data.pages);

  if (pdf.error) return <EmptyState>{t('workspace.files.preview_failed')}</EmptyState>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]">
      {pdf.data ? (
        <img
          src={`data:image/jpeg;base64,${pdf.data.image}`}
          alt={t('workspace.files.page', { page: String(page), pages: String(pages) })}
          className="w-full max-w-3xl justify-self-center"
        />
      ) : (
        <Loading />
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 border-t py-1.5 text-sm text-muted-foreground tabular-nums">
          <IconButton
            icon={ChevronLeft}
            label={t('workspace.files.page_back')}
            disabled={page === 1}
            onClick={() => {
              setPage(page - 1);
            }}
          />
          {t('workspace.files.page', { page: String(page), pages: String(pages) })}
          <IconButton
            icon={ChevronRight}
            label={t('workspace.files.page_next')}
            disabled={page === pages}
            onClick={() => {
              setPage(page + 1);
            }}
          />
        </div>
      )}
    </div>
  );
}

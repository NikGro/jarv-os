import type { ClientObject } from '@jarvos/schema';
import { Download } from 'lucide-react';
import { createElement } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { fileIcon } from '@/workspace/file-kind';
import { downloadHref, formatSize } from '@/workspace/paths';

/** Eine Datei, die der Agent anbietet: Art, Name und Größe, daneben der Knopf zum Herunterladen. */
export function FileCard({ file }: { file: ClientObject<'file'> }) {
  const { t, locale } = useI18n();
  const { name, path, size } = file.data;
  const type = /\.(\w{1,8})$/.exec(name)?.[1]?.toUpperCase();
  return (
    <div className="flex w-full max-w-md items-center gap-3 rounded-2xl border bg-card p-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
        {createElement(fileIcon(name), { className: 'size-5.5', 'aria-hidden': true })}
      </span>
      <div className="grid min-w-0 flex-1">
        <strong className="truncate font-medium" title={path}>
          {name}
        </strong>
        <span className="text-sm text-muted-foreground tabular-nums">
          {[type, formatSize(size, locale)].filter(Boolean).join(', ')}
        </span>
      </div>
      <Button size="icon" className="rounded-full" asChild>
        <a
          href={downloadHref(path)}
          download={name}
          aria-label={t('workspace.files.download_name', { name })}
          title={t('workspace.files.download')}
        >
          <Download />
        </a>
      </Button>
    </div>
  );
}

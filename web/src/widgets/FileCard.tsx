import type { JarvObject } from '@jarvos/schema';
import { Download } from 'lucide-react';
import { createElement, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { fileIcon, imageType } from '@/workspace/file-kind';
import { downloadHref, formatSize } from '@/workspace/paths';

type Attachment = Pick<JarvObject<'file'>['data'], 'name' | 'path' | 'size'>;

/** Nur lokale Rasterbilder. Die Downloadroute bleibt ein authentifizierter Anhang. */
export function ChatImage({ file, compact = false }: { file: Attachment; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  const type = imageType(file.name);
  if (!type || type === 'image/svg+xml' || failed) return null;
  return (
    <img
      loading="lazy"
      decoding="async"
      src={downloadHref(file.path)}
      alt={file.name}
      onError={() => {
        setFailed(true);
      }}
      className={
        compact
          ? 'size-11 shrink-0 rounded-lg object-cover'
          : 'max-h-[min(55dvh,480px)] max-w-full self-center rounded-xl object-contain'
      }
    />
  );
}

/** Eine Datei, die der Agent anbietet: Art, Name und Größe, daneben der Knopf zum Herunterladen. */
export function FileCard({ file }: { file: JarvObject<'file'> }) {
  return <ChatFile file={file.data} />;
}

export function ChatFile({ file }: { file: Attachment }) {
  const { t, locale } = useI18n();
  const { name, path, size } = file;
  const type = /\.(\w{1,8})$/.exec(name)?.[1]?.toUpperCase();
  return (
    <Card className="w-full min-w-0 max-w-md gap-2 p-2.5">
      <ChatImage key={path} file={file} />
      <div className="flex min-w-0 items-center gap-3">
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
    </Card>
  );
}

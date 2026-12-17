import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';

/** Punkt für die Verbindung zum Core; ohne Verbindung mit Hinweis. */
export function ConnectionBadge() {
  const { t } = useI18n();
  const { status } = useJarvState();
  const online = status === 'online';
  return (
    <span
      className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
      role="status"
      title={t(online ? 'connection.online' : 'connection.offline')}
    >
      <span
        className={cn(
          'size-2 shrink-0 rounded-full',
          online
            ? 'bg-success'
            : status === 'connecting'
              ? 'animate-pulse bg-warning'
              : 'bg-destructive',
        )}
      />
      {!online && <span className="truncate">{t('connection.offline')}</span>}
    </span>
  );
}

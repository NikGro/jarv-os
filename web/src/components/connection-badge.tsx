import { useI18n } from '@/i18n';
import { useConnectionStatus } from '@/jarv';
import { cn } from '@/lib/utils';

/** Hinweis, solange die Verbindung zum Core fehlt; mit Verbindung zeigt er nichts. */
export function ConnectionBadge({ className }: { className?: string }) {
  const { t } = useI18n();
  const status = useConnectionStatus();
  if (status === 'online') return null;
  const connecting = status === 'connecting';
  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground',
        className,
      )}
      role="status"
    >
      <span
        className={cn(
          'size-2 shrink-0 rounded-full',
          connecting ? 'animate-pulse bg-warning' : 'bg-destructive',
        )}
      />
      <span className="truncate">
        {t(connecting ? 'connection.connecting' : 'connection.offline')}
      </span>
    </span>
  );
}

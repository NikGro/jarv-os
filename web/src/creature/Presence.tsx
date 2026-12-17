import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { cn } from '@/lib/utils';
import type { Mood } from '@/creature/mood';
import { presenceOf, type PresenceTone } from '@/creature/presence';

const dots: Record<PresenceTone, string> = {
  ready: 'bg-success',
  busy: 'animate-pulse bg-primary',
  attention: 'bg-warning',
  asleep: 'bg-muted-foreground/45',
  trouble: 'bg-destructive',
  connecting: 'animate-pulse bg-warning',
};

/**
 * Name des Wesens mit Statuspunkt daneben und, wo Platz ist, dem Zustand in Worten:
 * wach, denkt nach, schläft, wartet auf dich oder ohne Verbindung.
 */
export function Presence({
  name,
  mood,
  detail = false,
  className,
}: {
  name: string;
  mood: Mood;
  /** Den Zustand zusätzlich als Text unter dem Namen zeigen. */
  detail?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const { status } = useJarvState();
  const presence = presenceOf(status, mood);
  const label =
    presence.kind === 'mood'
      ? t(`creature.mood.${presence.mood}`)
      : t(presence.status === 'connecting' ? 'connection.connecting' : 'connection.offline');
  return (
    <div className={cn('grid min-w-0 leading-tight', className)} role="status">
      <span className="flex min-w-0 items-center gap-1.5">
        <strong className="truncate font-semibold">{name}</strong>
        <span
          className={cn('size-2 shrink-0 rounded-full', dots[presence.tone])}
          title={label}
          aria-hidden="true"
        />
      </span>
      <span className={cn('truncate text-xs text-muted-foreground', !detail && 'sr-only')}>
        {label}
      </span>
    </div>
  );
}

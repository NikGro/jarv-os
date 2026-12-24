import { useI18n } from '@/i18n';
import { useConnectionStatus } from '@/jarv';
import { cn } from '@/lib/utils';
import type { Mood } from '@/creature/mood';
import { presenceOf, type PresenceTone } from '@/creature/presence-of';

const dots: Record<PresenceTone, string> = {
  ready: 'bg-success',
  busy: 'animate-pulse bg-primary',
  attention: 'bg-warning',
  asleep: 'bg-muted-foreground/45',
  trouble: 'bg-destructive',
  connecting: 'animate-pulse bg-warning',
};

/**
 * Name des Wesens mit Statuspunkt daneben. Seine Gefühle zeigt das Wesen selbst; in Worten
 * steht der Zustand nur für Screenreader da.
 */
export function Presence({
  name,
  mood,
  className,
}: {
  name: string;
  mood: Mood;
  className?: string;
}) {
  const { t } = useI18n();
  const status = useConnectionStatus();
  const presence = presenceOf(status, mood);
  const label =
    presence.kind === 'mood'
      ? t(`creature.mood.${presence.mood}`)
      : t(presence.status === 'connecting' ? 'connection.connecting' : 'connection.offline');
  return (
    <div className={cn('flex min-w-0 items-center gap-1.5', className)} role="status">
      <strong className="truncate font-semibold">{name}</strong>
      <span
        className={cn('size-2 shrink-0 rounded-full', dots[presence.tone])}
        title={label}
        aria-hidden="true"
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}

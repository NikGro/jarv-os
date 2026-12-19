import { cn } from '@/lib/utils';

/** Ein waagrechter Balken für einen Anteil von 0 bis 100 mit Beschriftung und Hinweis. */
export function Meter({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: number;
  hint?: string | null | undefined;
  className?: string | undefined;
}) {
  const percent = Math.round(Math.min(100, Math.max(0, value)));
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">{percent} %</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn('h-full rounded-full bg-primary', className)}
          style={{ width: `${String(percent)}%` }}
        />
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

import { cn } from '@/lib/utils';

/** Kleiner Punkt, der den Weg zu etwas Neuem weist, z. B. einem Update. */
export function BadgeDot({ label, className }: { label: string; className?: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('size-2 shrink-0 rounded-full bg-primary', className)}
    />
  );
}

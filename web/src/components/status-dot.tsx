import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatusTone = 'good' | 'pending' | 'bad' | 'off';

const tones: Record<StatusTone, string> = {
  good: 'bg-success',
  pending: 'animate-pulse bg-warning',
  bad: 'bg-destructive',
  off: 'bg-muted-foreground/50',
};

/** Farbiger Punkt mit Text für einen Zustand, z. B. „verbunden“. */
export function StatusDot({
  tone,
  className,
  children,
}: {
  tone: StatusTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-sm', className)}>
      <span className={cn('size-2 shrink-0 rounded-full', tones[tone])} aria-hidden="true" />
      {children}
    </span>
  );
}

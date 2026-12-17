import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Eine Einstellung: Beschriftung und Erklärung links, Schalter oder Auswahl rechts. */
export function SettingRow({
  label,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2', className)}>
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
        <span className="font-medium">{label}</span>
        {hint && <span className="text-sm text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

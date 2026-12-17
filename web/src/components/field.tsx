import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Beschriftetes Eingabefeld. Das `<label>` umschließt das Feld, so gehört die Beschriftung
 * ohne IDs dazu. Für Gruppen wie Umschalter `as="div"` nehmen und das Feld selbst benennen.
 */
export function Field({
  label,
  hint,
  as: Tag = 'label',
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  as?: 'label' | 'div';
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag className={cn('grid content-start gap-1.5', className)}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </Tag>
  );
}

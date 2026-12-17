import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';

/** Karte mit Symbol, Überschrift, optionaler Aktion rechts und kurzer Erklärung. */
export function Section({
  icon: Icon,
  title,
  description,
  action,
  className,
  children,
}: {
  icon?: LucideIcon;
  /** Ohne Titel, wenn die Seite den Bereich schon benennt. */
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Card className={className}>
      {(title || action || description) && (
        <div className="grid gap-1">
          {(title || action) && (
            <div className="flex min-h-8 flex-wrap items-center gap-2">
              {Icon && <Icon className="size-4.5 text-primary" aria-hidden="true" />}
              {title && <h2 className="mr-auto font-semibold">{title}</h2>}
              {action && <div className={title ? undefined : 'ml-auto'}>{action}</div>}
            </div>
          )}
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      {children}
    </Card>
  );
}

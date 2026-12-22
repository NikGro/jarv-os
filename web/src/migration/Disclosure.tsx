import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Eine ruhige Zeile, die sich zum Nachlesen aufklappen lässt; `aside` steht rechts daneben. */
export function Disclosure({
  icon: Icon,
  label,
  aside,
  children,
}: {
  icon?: LucideIcon;
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group/row min-w-0 flex-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        {Icon && <Icon className="size-4.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
        {aside !== undefined && <span className="text-muted-foreground tabular-nums">{aside}</span>}
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open/row:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="min-w-0 pb-3">{children}</div>
    </details>
  );
}

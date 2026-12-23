import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

/** Eine ruhige Zeile, die sich zum Nachlesen aufklappen lässt; `aside` steht rechts daneben. */
export function Disclosure({
  icon: Icon,
  label,
  aside,
  defaultOpen = false,
  className,
  children,
}: {
  icon?: LucideIcon;
  label: ReactNode;
  aside?: ReactNode;
  defaultOpen?: boolean;
  /** Für die Zeile selbst, etwa ihr Innenabstand. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="min-w-0 flex-1">
      <CollapsibleTrigger
        className={cn(
          'group/row flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          className,
        )}
      >
        {Icon && <Icon className="size-4.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
        {aside !== undefined && <span className="text-muted-foreground tabular-nums">{aside}</span>}
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/row:rotate-90"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="min-w-0 pb-3">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Dasselbe klein im Text: Pfeil, Bezeichnung und darunter, was sich dahinter verbirgt. */
export function Details({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Collapsible className="min-w-0">
      <CollapsibleTrigger className="group/details flex cursor-pointer items-center gap-1.5 rounded-lg text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ChevronRight
          className="size-3.5 shrink-0 transition-transform group-data-[state=open]/details:rotate-90"
          aria-hidden="true"
        />
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid min-w-0 grid-cols-1 gap-2 pt-2">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

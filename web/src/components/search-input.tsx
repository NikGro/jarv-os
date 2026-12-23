import { Search } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Suchfeld mit Lupe; gleiche Höhe wie Knöpfe, damit es mit ihnen in einer Zeile steht. */
export function SearchInput({
  className,
  flat = false,
  ...props
}: ComponentProps<typeof Input> & {
  /** Zurückhaltend, ohne Rand, wo die Suche nur Beiwerk ist. */
  flat?: boolean;
}) {
  return (
    <div className={cn('relative min-w-0 flex-1', className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        className={cn('rounded-full pl-10', flat && 'border-transparent bg-muted/60')}
        {...props}
      />
    </div>
  );
}

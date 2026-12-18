import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/** Runder Knopf nur mit Symbol; die Beschriftung steht im Tooltip und für Screenreader. */
export function IconButton({
  icon: Icon,
  label,
  className,
  size = 'icon',
  variant = 'ghost',
  ...props
}: {
  icon: LucideIcon;
  label: string;
} & Omit<ComponentProps<typeof Button>, 'children'>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          aria-label={label}
          className={cn('rounded-full text-muted-foreground hover:text-foreground', className)}
          {...props}
        >
          <Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

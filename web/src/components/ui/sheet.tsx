import { XIcon } from 'lucide-react';
import { Dialog as SheetPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const Sheet = SheetPrimitive.Root;

/** Vollbildseite über der Ansicht: Kopf mit Titel und Schließen, darunter scrollt der Inhalt. */
function SheetContent({
  title,
  closeLabel,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof SheetPrimitive.Content>, 'title'> & {
  title: string;
  closeLabel: string;
}) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Content
        data-slot="sheet-content"
        aria-describedby={undefined}
        className={cn(
          'fixed inset-x-0 top-0 z-50 h-(--app-height) overflow-y-auto bg-background pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98]',
          className,
        )}
        {...props}
      >
        <div
          data-slot="sheet-header"
          className="sticky top-0 z-10 bg-background pt-(--page-top) pb-4"
        >
          <div className="mx-auto flex min-h-10 w-full max-w-3xl items-center justify-between gap-2 px-4 md:px-6">
            <SheetPrimitive.Title className="text-xl font-semibold tracking-tight md:text-2xl">
              {title}
            </SheetPrimitive.Title>
            <SheetPrimitive.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                className="-mr-2 rounded-full text-muted-foreground"
                aria-label={closeLabel}
              >
                <XIcon />
              </Button>
            </SheetPrimitive.Close>
          </div>
        </div>
        <div className="mx-auto w-full max-w-3xl px-4 md:px-6">{children}</div>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetContent };

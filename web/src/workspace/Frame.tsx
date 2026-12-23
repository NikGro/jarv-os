import type { ComponentProps, ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { Creature } from '@/creature/Creature';
import { cn } from '@/lib/utils';

/** Der gemeinsame Rahmen von Dateien, Terminal und Desktop. */
export function Frame({ className, ...props }: ComponentProps<typeof Card>) {
  return <Card className={cn('gap-0 overflow-hidden p-0', className)} {...props} />;
}

/** Schmale Kopfzeile im Rahmen: worum es geht, rechts die Knöpfe. */
export function FrameHeader({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-12 items-center gap-1 border-b px-3 py-1.5">{children}</header>
  );
}

/** Solange es nichts zu sehen gibt: das ruhende Wesen und ein kurzer Satz. */
export function Resting({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-64 place-content-center justify-items-center gap-3 p-6 text-center text-muted-foreground">
      <Creature size={72} mood="sleeping" />
      <p className="max-w-xs">{children}</p>
    </div>
  );
}

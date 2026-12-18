import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Rahmen einer Ansicht: lesbare Breite, Abstand zum Rand, scrollt im Inhaltsbereich. */
export function Page({
  wide = false,
  className,
  ...props
}: ComponentProps<'div'> & { wide?: boolean }) {
  return (
    <div
      className={cn(
        'mx-auto grid w-full grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-5 pb-12 md:px-6 md:pt-7',
        wide ? 'max-w-6xl' : 'max-w-3xl',
        className,
      )}
      {...props}
    />
  );
}

/** Kopf einer Ansicht: Titel, daneben Zähler oder Aktionen. */
export function PageHeader({
  title,
  children,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex flex-wrap items-center gap-3', className)}>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </header>
  );
}

/** Leerer Zustand: kurzer Satz, was man hier tun kann. */
export function EmptyState({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('px-2 py-8 text-center text-muted-foreground', className)} {...props} />;
}

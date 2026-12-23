import { ArrowLeft } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

/** Auf dem Handy: zurück ins Menü, aus dem die Ansicht kam. */
function BackLink({ href }: { href: string }) {
  const { t } = useI18n();
  return (
    <Button variant="ghost" size="icon" className="-ml-2 rounded-full md:hidden" asChild>
      <a href={href} aria-label={t('common.back')} title={t('common.back')}>
        <ArrowLeft />
      </a>
    </Button>
  );
}

/**
 * Rahmen einer Ansicht: lesbare Breite, Abstand zum Rand, scrollt im Inhaltsbereich. Oben
 * beginnt der Titel unter der Statusleiste, der Inhalt scrollt darunter durch.
 */
export function Page({
  wide = false,
  className,
  ...props
}: ComponentProps<'div'> & { wide?: boolean }) {
  return (
    <div
      className={cn(
        'mx-auto grid w-full grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-(--page-top) pb-[calc(var(--covered)+1.5rem)] md:px-6 md:pt-7 md:pb-[calc(var(--keyboard)+3rem)]',
        wide ? 'max-w-6xl' : 'max-w-3xl',
        className,
      )}
      {...props}
    />
  );
}

/** Kopf einer Ansicht: Titel, daneben Zähler oder Aktionen; `back` führt auf dem Handy zurück. */
export function PageHeader({
  title,
  back,
  children,
  className,
}: {
  title: ReactNode;
  back?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex min-h-10 flex-wrap items-center gap-2', className)}>
      {back && <BackLink href={back} />}
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </header>
  );
}

/** Leerer Zustand: kurzer Satz, was man hier tun kann. */
export function EmptyState({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('px-2 py-8 text-center text-muted-foreground', className)} {...props} />;
}

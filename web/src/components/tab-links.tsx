import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/** Reiter als Links: jeder Reiter hat eine eigene Adresse, die Seite bleibt verlinkbar. */
export function TabLinks({
  label,
  tabs,
  className,
}: {
  label: string;
  tabs: readonly { href: string; label: string; active: boolean }[];
  className?: string;
}) {
  const bar = useRef<HTMLElement>(null);
  const active = tabs.find((tab) => tab.active)?.href;
  // Passen nicht alle nebeneinander, rückt der gewählte Reiter ins Bild.
  useEffect(() => {
    const nav = bar.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current=page]');
    if (!nav || !link) return;
    const left = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
    nav.scrollTo({ left });
  }, [active]);
  return (
    <nav
      ref={bar}
      aria-label={label}
      className={cn(
        'relative inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full bg-muted p-1 scrollbar-none',
        className,
      )}
    >
      {tabs.map((tab) => (
        <a
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? 'page' : undefined}
          className="inline-flex h-8 items-center rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm md:px-3.5 md:text-sm"
        >
          {tab.label}
        </a>
      ))}
    </nav>
  );
}

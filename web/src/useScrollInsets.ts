import { useLayoutEffect, type RefObject } from 'react';

/** Reserviert im Scrollinhalt den Platz, den überlagerte Leisten tatsächlich belegen. */
export function useScrollInsets(
  viewport: RefObject<HTMLElement | null>,
  top: RefObject<HTMLElement | null>,
  bottom: RefObject<HTMLElement | null>,
  enabled = true,
) {
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || !enabled) return;
    const bars = [top.current, bottom.current];
    const measure = () => {
      element.style.setProperty('--scroll-top-inset', String(bars[0]?.offsetHeight ?? 0) + 'px');
      element.style.setProperty('--scroll-bottom-inset', String(bars[1]?.offsetHeight ?? 0) + 'px');
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const bar of bars) if (bar) observer.observe(bar);
    return () => {
      observer.disconnect();
      element.style.removeProperty('--scroll-top-inset');
      element.style.removeProperty('--scroll-bottom-inset');
    };
  }, [viewport, top, bottom, enabled]);
}

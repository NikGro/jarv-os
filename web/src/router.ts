import { useEffect, useState } from 'react';

export const views = ['chat', 'triggers', 'workspace', 'memory', 'settings'] as const;
export type View = (typeof views)[number];

/** Wo die Oberfläche gerade ist: Ansicht und optional ein Unterpfad, z. B. `#chat/<id>`. */
export interface Route {
  view: View;
  param: string | null;
}

/** Links von früher, als „Skills & Tools“ eine eigene Ansicht war; sie stehen noch in Gesprächen. */
function current(path: string): string {
  if (!/^skills(\/|$)/.test(path)) return path;
  return `workspace/${path.replace(/^skills(\/|%2F)tools/i, 'skills/connectors')}`;
}

export function parseHash(hash: string): Route {
  const [view = '', ...rest] = current(hash.replace(/^#\/?/, '')).split('/');
  let param: string | null = null;
  try {
    if (rest.length) param = decodeURIComponent(rest.join('/'));
  } catch {
    return { view: 'chat', param: null };
  }
  const known = views.find((v) => v === view);
  return known ? { view: known, param } : { view: 'chat', param: null };
}

export function routeHref(view: View, param?: string | null): string {
  return param ? `#${view}/${encodeURIComponent(param)}` : `#${view}`;
}

export function navigate(view: View, param?: string | null): void {
  const href = routeHref(view, param);
  if (location.hash === href) return;
  history.pushState(null, '', href);
  window.dispatchEvent(new Event('jarvos:navigate'));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash));
    };
    // Interne Links bleiben auch in der installierten Web-App im selben Dokument.
    const follow = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      const hash = link?.getAttribute('href');
      if (!link || link.target || link.hasAttribute('download') || !hash?.startsWith('#')) return;
      const route = parseHash(hash);
      if (route.view === 'chat' && !hash.startsWith('#chat')) return;
      event.preventDefault();
      navigate(route.view, route.param);
    };
    document.addEventListener('click', follow);
    window.addEventListener('jarvos:navigate', onChange);
    window.addEventListener('hashchange', onChange);
    return () => {
      document.removeEventListener('click', follow);
      window.removeEventListener('jarvos:navigate', onChange);
      window.removeEventListener('hashchange', onChange);
    };
  }, []);
  return route;
}

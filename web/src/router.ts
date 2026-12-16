import { useEffect, useState } from 'react';

export const views = [
  'chat',
  'tasks',
  'lists',
  'automations',
  'workspace',
  'memory',
  'settings',
] as const;
export type View = (typeof views)[number];

/** Wo die Oberfläche gerade ist: Ansicht und optional ein Unterpfad, z. B. `#chat/<id>`. */
export interface Route {
  view: View;
  param: string | null;
}

export function parseHash(hash: string): Route {
  const [view = '', ...rest] = hash.replace(/^#\/?/, '').split('/');
  const param = rest.length > 0 ? decodeURIComponent(rest.join('/')) : null;
  const known = views.find((v) => v === view);
  return known ? { view: known, param } : { view: 'chat', param: null };
}

export function routeHref(view: View, param?: string | null): string {
  return param ? `#${view}/${encodeURIComponent(param)}` : `#${view}`;
}

export function navigate(view: View, param?: string | null): void {
  location.hash = routeHref(view, param);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash));
    };
    window.addEventListener('hashchange', onChange);
    return () => {
      window.removeEventListener('hashchange', onChange);
    };
  }, []);
  return route;
}

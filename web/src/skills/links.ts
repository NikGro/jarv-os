import { navigate, routeHref } from '@/router';

/** Unterpfade von „Skills & Tools“ im Arbeitsplatz, etwa `connectors/catalog`. */
const param = (path?: string) => (path ? `skills/${path}` : 'skills');

export const skillsHref = (path?: string): string => routeHref('workspace', param(path));

export function openSkills(path?: string): void {
  navigate('workspace', param(path));
}

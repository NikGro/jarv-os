import { FILE_DOWNLOAD_PATH } from '@jarvos/schema';

/** Pfade und Anzeige für den Arbeitsplatz, ohne Abhängigkeit von der Oberfläche. */

/** Die Reiter des Arbeitsplatzes, in dieser Reihenfolge. */
export const WORKSPACE_TABS = ['files', 'terminal', 'desktop', 'watchers', 'skills'] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];

const isTab = (value: string): value is WorkspaceTab =>
  (WORKSPACE_TABS as readonly string[]).includes(value);

/** Unterpfade: ein Reiter wie `terminal`, dazu `files/<ordner>`, `file/<datei>`, `skills/<…>`. */
export function parseWorkspaceParam(param: string | null): {
  tab: WorkspaceTab;
  folder: string;
  file: string | null;
  /** Was hinter `skills/` steht. */
  skills: string;
} {
  const [first = '', ...rest] = (param ?? '').split('/');
  const path = rest.join('/');
  if (first === 'file' && path) return { tab: 'files', folder: '', file: path, skills: '' };
  if (first !== 'files' && isTab(first))
    return { tab: first, folder: '', file: null, skills: first === 'skills' ? path : '' };
  return { tab: 'files', folder: first === 'files' ? path : '', file: null, skills: '' };
}

/** Der Ordner, in dem eine Datei liegt; `''` ist das Zuhause. */
export function parentOf(path: string): string {
  return path.split('/').slice(0, -1).join('/');
}

/** Verbindet Ordner und Name zu einem Pfad relativ zum Zuhause. */
export function joinPath(folder: string, name: string): string {
  return [folder, name.trim().replace(/^\/+|\/+$/g, '')].filter(Boolean).join('/');
}

/** Die Adresse, unter der eine Datei herunterlädt. */
export function downloadHref(path: string): string {
  return `${FILE_DOWNLOAD_PATH}?path=${encodeURIComponent(path)}`;
}

/** Dateigröße für Menschen, z. B. „12 KB“. */
export function formatSize(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toLocaleString(locale, { maximumFractionDigits: digits })} ${units[unit] ?? ''}`;
}

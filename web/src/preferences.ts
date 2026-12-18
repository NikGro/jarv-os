import { isLocale, matchLocale, type Locale } from '@jarvos/i18n';
import type { ThemePreference } from '@jarvos/theme';

/** Einstellungen, die pro Gerät gelten und deshalb im Browser gespeichert werden. */
const keys = {
  locale: 'jarvos.locale',
  theme: 'jarvos.theme',
  advanced: 'jarvos.advanced',
} as const;

const themePreferences: readonly ThemePreference[] = ['system', 'dark', 'light'];

export function parseThemePreference(value: string | null): ThemePreference {
  return themePreferences.find((p) => p === value) ?? 'system';
}

export function parseLocale(value: string | null, preferred: readonly string[]): Locale {
  return value !== null && isLocale(value) ? value : matchLocale(preferred);
}

export function loadThemePreference(): ThemePreference {
  return parseThemePreference(localStorage.getItem(keys.theme));
}

export function saveThemePreference(preference: ThemePreference): void {
  localStorage.setItem(keys.theme, preference);
}

export function loadLocale(): Locale {
  return parseLocale(localStorage.getItem(keys.locale), navigator.languages);
}

export function saveLocale(locale: Locale): void {
  localStorage.setItem(keys.locale, locale);
}

/** Erweiterter Modus: Arbeitsplatz selbst bearbeiten und eine eigene Shell öffnen. */
export function loadAdvancedMode(): boolean {
  return localStorage.getItem(keys.advanced) === 'on';
}

export function saveAdvancedMode(on: boolean): void {
  if (on) localStorage.setItem(keys.advanced, 'on');
  else localStorage.removeItem(keys.advanced);
}

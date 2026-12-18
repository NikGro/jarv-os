import { isLocale, matchLocale, type Locale } from '@jarvos/i18n';
import type { ThemePreference } from '@jarvos/theme';

/** Einstellungen, die pro Gerät gelten und deshalb im Browser gespeichert werden. */
const keys = {
  locale: 'jarvos.locale',
  theme: 'jarvos.theme',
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

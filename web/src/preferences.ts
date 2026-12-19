import { isLocale, matchLocale, type Locale } from '@jarvos/i18n';
import type { ThemePreference } from '@jarvos/theme';

/** Einstellungen, die pro Gerät gelten und deshalb im Browser gespeichert werden. */
const keys = {
  locale: 'jarvos.locale',
  theme: 'jarvos.theme',
  creaturePlace: 'jarvos.creature-place',
} as const;

const themePreferences: readonly ThemePreference[] = ['system', 'dark', 'light'];

/** Wo das Wesen im Chat sitzt: oben über dem Verlauf oder neben dem Eingabefeld. */
export const CREATURE_PLACES = ['top', 'composer'] as const;
export type CreaturePlace = (typeof CREATURE_PLACES)[number];

const listeners = new Set<() => void>();

/** Meldet Änderungen der Geräte-Einstellungen, aus diesem Tab und aus anderen. */
export function subscribePreferences(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener('storage', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function parseThemePreference(value: string | null): ThemePreference {
  return themePreferences.find((p) => p === value) ?? 'system';
}

export function parseLocale(value: string | null, preferred: readonly string[]): Locale {
  return value !== null && isLocale(value) ? value : matchLocale(preferred);
}

export function parseCreaturePlace(value: string | null): CreaturePlace {
  return CREATURE_PLACES.find((p) => p === value) ?? 'top';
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

export function loadCreaturePlace(): CreaturePlace {
  return parseCreaturePlace(localStorage.getItem(keys.creaturePlace));
}

export function saveCreaturePlace(place: CreaturePlace): void {
  localStorage.setItem(keys.creaturePlace, place);
  for (const listener of listeners) listener();
}

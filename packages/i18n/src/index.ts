import { IntlMessageFormat } from 'intl-messageformat';
import de from '../locales/de.json' with { type: 'json' };
import en from '../locales/en.json' with { type: 'json' };

/** Alle Übersetzungsschlüssel. Deutsch ist die Quelle, jede Sprache muss dieselben Schlüssel haben. */
export type MessageKey = keyof typeof de;
export type Messages = Record<MessageKey, string>;

export const locales = { de, en } satisfies Record<string, Messages>;
export type Locale = keyof typeof locales;

/** Sprache, auf die zurückgefallen wird, wenn eine Übersetzung fehlt. */
export const fallbackLocale: Locale = 'en';

/** Anzeigename jeder Sprache in ihrer eigenen Sprache. */
export const localeNames: Record<Locale, string> = { de: 'Deutsch', en: 'English' };

export function isLocale(value: string): value is Locale {
  return Object.hasOwn(locales, value);
}

/** Wählt die beste unterstützte Sprache aus einer Liste bevorzugter Sprachen (z. B. navigator.languages). */
export function matchLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0] ?? '';
    if (isLocale(base)) return base;
  }
  return fallbackLocale;
}

export type Values = Record<string, string | number | Date>;
export type Translate = (key: MessageKey, values?: Values) => string;

/** Erzeugt eine Übersetzungsfunktion für eine Sprache. Formate werden zwischengespeichert. */
export function createTranslator(locale: Locale): Translate {
  const cache = new Map<MessageKey, IntlMessageFormat>();
  return (key, values) => {
    let format = cache.get(key);
    if (!format) {
      const message = (locales[locale] as Partial<Messages>)[key] ?? locales[fallbackLocale][key];
      format = new IntlMessageFormat(message, locale);
      cache.set(key, format);
    }
    return String(format.format(values));
  };
}

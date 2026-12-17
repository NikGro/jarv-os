import { createTranslator, matchLocale, type Locale, type Translate } from '@jarvos/i18n';
import { getLocales } from 'expo-localization';

/** Die App spricht die Sprache des Handys, soweit Jarv-OS sie kann. */
export const locale: Locale = matchLocale(getLocales().map((l) => l.languageTag));
export const t: Translate = createTranslator(locale);

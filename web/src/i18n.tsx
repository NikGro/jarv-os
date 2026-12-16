import { createTranslator, type Locale, type Translate } from '@jarvos/i18n';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadLocale, saveLocale } from './preferences.js';

interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(loadLocale);
  useEffect(() => {
    saveLocale(locale);
    document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo(() => ({ locale, setLocale, t: createTranslator(locale) }), [locale]);
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const value = use(I18nContext);
  if (!value) throw new Error('useI18n braucht einen I18nProvider');
  return value;
}

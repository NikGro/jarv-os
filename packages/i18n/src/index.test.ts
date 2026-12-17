import { describe, expect, it } from 'vitest';
import { TYPE, parse, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';
import { createTranslator, locales, matchLocale, type Locale } from './index.js';

function placeholders(elements: MessageFormatElement[]): string[] {
  return elements.flatMap((el) => {
    if (el.type === TYPE.literal || el.type === TYPE.pound) return [];
    const nested =
      'options' in el
        ? Object.values(el.options).flatMap((option) => placeholders(option.value))
        : [];
    return [el.value, ...nested];
  });
}

const entries = Object.entries(locales) as [Locale, Record<string, string>][];

describe('Übersetzungsdateien', () => {
  const keys = Object.keys(locales.de).sort();

  it.each(entries)('%s hat genau dieselben Schlüssel wie de', (_locale, messages) => {
    expect(Object.keys(messages).sort()).toEqual(keys);
  });

  it.each(entries)(
    '%s: alle Texte sind gültiges ICU mit denselben Platzhaltern',
    (_l, messages) => {
      for (const key of keys) {
        const own = new Set(placeholders(parse(messages[key] ?? '')));
        const source = new Set(placeholders(parse(locales.de[key as keyof typeof locales.de])));
        expect(own, key).toEqual(source);
      }
    },
  );
});

describe('createTranslator', () => {
  it('setzt Platzhalter und Mehrzahl ein', () => {
    const t = createTranslator('de');
    expect(t('notifications.unread', { count: 1 })).toBe('Eine ungelesene Benachrichtigung');
    expect(t('notifications.unread', { count: 3 })).toBe('3 ungelesene Benachrichtigungen');
    expect(createTranslator('en')('greeting', { name: 'Nova' })).toBe(
      'What are we working on today, Nova?',
    );
  });
});

describe('matchLocale', () => {
  it('wählt die erste unterstützte Sprache, sonst Englisch', () => {
    expect(matchLocale(['fr-FR', 'de-AT', 'en'])).toBe('de');
    expect(matchLocale(['fr'])).toBe('en');
  });
});

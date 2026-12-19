import { describe, expect, it } from 'vitest';
import { parseCreaturePlace, parseLocale, parseThemePreference } from '@/preferences';

describe('parseThemePreference', () => {
  it('fällt bei unbekannten Werten auf „system“ zurück', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('neon')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
  });
});

describe('parseCreaturePlace', () => {
  it('setzt das Wesen ohne gültige Wahl nach oben', () => {
    expect(parseCreaturePlace('composer')).toBe('composer');
    expect(parseCreaturePlace('links')).toBe('top');
    expect(parseCreaturePlace(null)).toBe('top');
  });
});

describe('parseLocale', () => {
  it('nimmt die gespeicherte Sprache, sonst die des Browsers', () => {
    expect(parseLocale('en', ['de-DE'])).toBe('en');
    expect(parseLocale(null, ['de-DE'])).toBe('de');
    expect(parseLocale('xx', ['fr'])).toBe('en');
  });
});

import { describe, expect, it } from 'vitest';
import { parseLocale, parseThemePreference } from './preferences.js';

describe('parseThemePreference', () => {
  it('fällt bei unbekannten Werten auf „system“ zurück', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('neon')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
  });
});

describe('parseLocale', () => {
  it('nimmt die gespeicherte Sprache, sonst die des Browsers', () => {
    expect(parseLocale('en', ['de-DE'])).toBe('en');
    expect(parseLocale(null, ['de-DE'])).toBe('de');
    expect(parseLocale('xx', ['fr'])).toBe('en');
  });
});

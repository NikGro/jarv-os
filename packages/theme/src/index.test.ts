import { wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';
import {
  createTheme,
  defaultCreatureColor,
  minContrast,
  resolveMode,
  themeToCssVariables,
  type ThemeMode,
} from './index.js';

const modes: ThemeMode[] = ['dark', 'light'];
const samples = [
  defaultCreatureColor,
  '#000000',
  '#ffffff',
  '#ffff00',
  '#1a237e',
  '#00e5ff',
  '#7a7a7a',
  ...Array.from({ length: 24 }, (_, i) => `hsl(${String(i * 15)} 80% 50%)`),
];

describe('createTheme', () => {
  it.each(modes)('ist im %s-Modus für jede Farbe des Wesens lesbar', (mode) => {
    for (const color of samples) {
      const theme = createTheme(color, mode);
      expect(wcagContrast(theme.accent, theme.background), color).toBeGreaterThanOrEqual(
        minContrast,
      );
      expect(wcagContrast(theme.onAccent, theme.accent), color).toBeGreaterThanOrEqual(minContrast);
      expect(wcagContrast(theme.text, theme.background)).toBeGreaterThanOrEqual(7);
    }
  });

  it('lässt lesbare Farben unverändert', () => {
    expect(createTheme('#f2780c', 'dark').accent).toBe('#f2780c');
  });

  it('hält Bedeutungsfarben unabhängig vom Wesen fest', () => {
    for (const mode of modes) {
      expect(createTheme('#00ff00', mode).danger).toBe(createTheme('#ff00ff', mode).danger);
    }
  });

  it('lehnt ungültige Farben ab', () => {
    expect(() => createTheme('keine-farbe', 'dark')).toThrow();
  });
});

describe('themeToCssVariables', () => {
  it('setzt den Akzent des Wesens als Hauptfarbe von shadcn/ui', () => {
    const theme = createTheme(defaultCreatureColor, 'light');
    const vars = themeToCssVariables(theme);
    expect(vars['--primary']).toBe(theme.accent);
    expect(vars['--accent']).toBe(theme.accentSoft);
    expect(Object.values(vars).every((value) => value.length > 0)).toBe(true);
  });
});

describe('resolveMode', () => {
  it('folgt dem System nur bei „system“', () => {
    expect(resolveMode('system', true)).toBe('dark');
    expect(resolveMode('system', false)).toBe('light');
    expect(resolveMode('light', true)).toBe('light');
  });
});

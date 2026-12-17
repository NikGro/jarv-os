import { objectsOfKind } from '@jarvos/sdk';
import { createTheme, defaultCreatureColor, type Theme } from '@jarvos/theme';
import { createContext, use, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useJarvState } from './jarv';

const ThemeContext = createContext<Theme>(createTheme(defaultCreatureColor, 'dark'));

export function useTheme(): Theme {
  return use(ThemeContext);
}

/** Akzent aus der Farbe des Wesens, Hell oder Dunkel wie das Handy. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const { objects } = useJarvState();
  const color = objectsOfKind(objects, 'creature')[0]?.data.color ?? defaultCreatureColor;
  const mode = scheme === 'light' ? 'light' : 'dark';
  const theme = useMemo(() => createTheme(color, mode), [color, mode]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

/** Für Bildschirme vor dem Koppeln, ohne Verbindung zum Gerät. */
export function StandaloneTheme({ children }: { children: ReactNode }) {
  const mode = useColorScheme() === 'light' ? 'light' : 'dark';
  const theme = useMemo(() => createTheme(defaultCreatureColor, mode), [mode]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

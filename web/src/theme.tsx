import { objectsOfKind } from '@jarvos/sdk';
import {
  createTheme,
  defaultCreatureColor,
  resolveMode,
  themeToCssVariables,
  type ThemeMode,
  type ThemePreference,
} from '@jarvos/theme';
import {
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useJarvState } from '@/jarv';
import { loadThemePreference, saveThemePreference } from '@/preferences';

interface ThemeContextValue {
  mode: ThemeMode;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function useSystemPrefersDark(): boolean {
  return useSyncExternalStore(
    (listener) => {
      darkQuery.addEventListener('change', listener);
      return () => {
        darkQuery.removeEventListener('change', listener);
      };
    },
    () => darkQuery.matches,
  );
}

/** Setzt die Design-Tokens: Akzent aus der Farbe des Wesens, Modus aus der Einstellung. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState(loadThemePreference);
  const systemPrefersDark = useSystemPrefersDark();
  const { objects } = useJarvState();
  const color = objectsOfKind(objects, 'creature')[0]?.data.color ?? defaultCreatureColor;
  const mode = resolveMode(preference, systemPrefersDark);

  useEffect(() => {
    saveThemePreference(preference);
  }, [preference]);

  // Vor dem Zeichnen setzen, damit keine Farben aufblitzen.
  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(themeToCssVariables(createTheme(color, mode)))) {
      root.style.setProperty(name, value);
    }
    root.dataset.mode = mode;
    root.style.colorScheme = mode;
  }, [color, mode]);

  const value = useMemo(() => ({ mode, preference, setPreference }), [mode, preference]);
  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useThemePreference(): ThemeContextValue {
  const value = use(ThemeContext);
  if (!value) throw new Error('useThemePreference braucht einen ThemeProvider');
  return value;
}

import {
  clampChroma,
  formatHex,
  modeHsl,
  modeLrgb,
  modeOklch,
  modeRgb,
  parse,
  useMode,
  wcagContrast,
  type Oklch,
} from 'culori/fn';

// Nur die benötigten Farbräume laden, damit das Paket im Browser klein bleibt.
useMode(modeRgb);
useMode(modeLrgb);
useMode(modeHsl);
const oklch = useMode(modeOklch);

/** Darstellungsmodus. `system` folgt der Einstellung von Gerät bzw. Browser. */
export type ThemeMode = 'dark' | 'light';
export type ThemePreference = ThemeMode | 'system';

/** Standardfarbe, solange kein Wesen gestaltet ist. */
export const defaultCreatureColor = '#f2780c';

/** Mindestkontrast für normalen Text nach WCAG 2.2 AA. */
export const minContrast = 4.5;

/** Bedeutungsfarben ändern sich nie mit dem Wesen. */
const semantic = {
  dark: { danger: '#ff6b5e', success: '#4fd08a', warning: '#f5c542' },
  light: { danger: '#c4271b', success: '#17824a', warning: '#8a6100' },
} as const;

const base = {
  dark: { background: '#0d0b0a', text: '#f6f1ea', textMuted: '#b5aca2' },
  light: { background: '#faf6f0', text: '#1b1714', textMuted: '#5f5750' },
} as const;

const white = '#ffffff';
const black = '#000000';

function toOklch(color: string): Oklch {
  const parsed = parse(color);
  const result = parsed && oklch(parsed);
  if (!result) throw new Error(`Ungültige Farbe: ${color}`);
  return { ...result, h: result.h ?? 0 };
}

function hex(color: Oklch): string {
  return formatHex(clampChroma(color, 'oklch'));
}

/** Verschiebt nur die Helligkeit, bis die Farbe auf dem Hintergrund lesbar ist. */
function readableOn(color: Oklch, background: string, mode: ThemeMode): Oklch {
  if (wcagContrast(hex(color), background) >= minContrast) return color;
  const step = mode === 'dark' ? 0.01 : -0.01;
  let candidate = color;
  for (let i = 0; i < 100 && wcagContrast(hex(candidate), background) < minContrast; i++) {
    candidate = { ...candidate, l: Math.min(1, Math.max(0, candidate.l + step)) };
  }
  return candidate;
}

function withAlpha(color: Oklch, alpha: number): string {
  const { r, g, b } = hexToRgb(hex(color));
  return `rgb(${String(r)} ${String(g)} ${String(b)} / ${String(alpha)})`;
}

function hexToRgb(value: string): { r: number; g: number; b: number } {
  const n = Number.parseInt(value.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Alle Design-Tokens eines Themes als CSS-Variablen-Werte. */
export interface Theme {
  mode: ThemeMode;
  /** Die Farbe des Wesens selbst, unverändert (für die Gestalt des Wesens). */
  creature: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  onAccent: string;
  glow: string;
  background: string;
  backgroundGlow: string;
  surface: string;
  /** Kräftigere Fläche für Eingaben, Menüs und Seitenleiste. */
  surfaceRaised: string;
  /** Deckende Fläche für schwebende Menüs und Dialoge. */
  popover: string;
  surfaceBorder: string;
  text: string;
  textMuted: string;
  danger: string;
  success: string;
  warning: string;
}

/**
 * Leitet aus der Farbe des Wesens ein vollständiges Theme ab.
 * Garantiert: Akzent auf Hintergrund und Text auf Akzent erfüllen WCAG AA.
 */
export function createTheme(creatureColor: string, mode: ThemeMode): Theme {
  const source = toOklch(creatureColor);
  const { background, text, textMuted } = base[mode];
  const accent = readableOn(source, background, mode);
  const accentHex = hex(accent);
  const onAccent = wcagContrast(white, accentHex) >= wcagContrast(black, accentHex) ? white : black;
  const hover = { ...accent, l: accent.l + (mode === 'dark' ? 0.06 : -0.06) };

  return {
    mode,
    creature: hex(source),
    accent: accentHex,
    accentHover: hex(hover),
    accentSoft: withAlpha(accent, mode === 'dark' ? 0.16 : 0.12),
    onAccent,
    glow: withAlpha(source, mode === 'dark' ? 0.2 : 0.12),
    background,
    backgroundGlow: withAlpha({ ...source, l: 0.55 }, mode === 'dark' ? 0.07 : 0.05),
    surface: mode === 'dark' ? 'rgb(255 255 255 / 0.05)' : 'rgb(255 255 255 / 0.7)',
    surfaceRaised: mode === 'dark' ? 'rgb(255 255 255 / 0.08)' : 'rgb(255 255 255 / 0.95)',
    popover: mode === 'dark' ? '#1c1916' : '#ffffff',
    surfaceBorder: mode === 'dark' ? 'rgb(255 255 255 / 0.1)' : 'rgb(0 0 0 / 0.08)',
    text,
    textMuted,
    ...semantic[mode],
  };
}

/**
 * Wandelt ein Theme in die CSS-Variablen von shadcn/ui um. Dort ist `primary` die
 * Hauptfarbe (bei uns der Akzent des Wesens) und `accent` die zarte Fläche für
 * Hover und Auswahl.
 */
export function themeToCssVariables(theme: Theme): Record<string, string> {
  return {
    '--background': theme.background,
    '--foreground': theme.text,
    '--card': theme.surface,
    '--card-foreground': theme.text,
    '--popover': theme.popover,
    '--popover-foreground': theme.text,
    '--primary': theme.accent,
    '--primary-foreground': theme.onAccent,
    '--primary-hover': theme.accentHover,
    '--secondary': theme.surfaceRaised,
    '--secondary-foreground': theme.text,
    '--muted': theme.surface,
    '--muted-foreground': theme.textMuted,
    '--accent': theme.accentSoft,
    '--accent-foreground': theme.text,
    '--destructive': theme.danger,
    '--success': theme.success,
    '--warning': theme.warning,
    '--border': theme.surfaceBorder,
    '--input': theme.surfaceBorder,
    '--ring': theme.accent,
    '--creature': theme.creature,
    '--glow': theme.glow,
    '--background-glow': theme.backgroundGlow,
  };
}

/** Ermittelt den tatsächlichen Modus aus der Einstellung. */
export function resolveMode(preference: ThemePreference, systemPrefersDark: boolean): ThemeMode {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

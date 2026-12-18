import { uiBlocksToText } from '@jarvos/schema';

/**
 * Macht aus Markdown einen Text zum Vorlesen: UI-Bausteine werden zu ihrer Textfassung,
 * Code, Tabellen und Bilder fallen weg,
 * Links werden zu ihrem Text, Auszeichnungen verschwinden.
 */
export function speakableText(markdown: string): string {
  return uiBlocksToText(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/^\s*(?:-{3,}|\*{3,})\s*$/gm, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** Das BCP-47-Kürzel für Spracherkennung und -ausgabe im Browser. */
export function speechLocale(locale: string): string {
  const regions: Record<string, string> = { de: 'de-DE', en: 'en-US' };
  return regions[locale] ?? locale;
}

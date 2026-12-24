import { z } from 'zod';

/**
 * So lang darf das Ergebnis eines Werkzeugs sein, in Zeichen. Ab 50.000 legt Claude Code es in
 * eine Datei, an die der Agent nicht herankommt, und zeigt ihm nur den Anfang.
 */
export const RESULT_LIMIT = 40_000;

/** So viel liefert ein Lesewerkzeug je Aufruf; dahinter ist Platz für den Hinweis. */
const PAGE = RESULT_LIMIT - 1000;

/** Die Eingabe, mit der ein Lesewerkzeug einen langen Text fortsetzt; der Abschnitt davor nennt sie. */
export const OffsetInput = z.number().int().min(0).default(0);

/** Ein Abschnitt eines Textes; geht er weiter, steht am Ende, wo. */
export function excerpt(text: string, offset = 0): string {
  const end = offset + PAGE;
  if (end >= text.length) return text.slice(offset);
  return `${text.slice(offset, end)}\n\n(continues at offset ${String(end)} of ${String(text.length)})`;
}

/**
 * Kürzt ein Ergebnis, das niemand in Abschnitten liest, und sagt es dem Agenten. Es fehlt die
 * Mitte: Am Anfang steht, worum es geht, am Ende stehen Fehler und das Neueste.
 */
export function fitResult(text: string): string {
  if (text.length <= RESULT_LIMIT) return text;
  const head = Math.round(PAGE * 0.4);
  const tail = PAGE - head;
  const missing = String(text.length - PAGE);
  return `${text.slice(0, head)}\n\n(${missing} characters cut out here. Narrow the call down, or write the output to a file and read it in parts.)\n\n${text.slice(-tail)}`;
}

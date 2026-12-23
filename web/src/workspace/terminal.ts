/** So viele Zeilen und Zeichen zeigt das Terminal je Ausgabe, bevor man sie aufklappt. */
const VISIBLE_LINES = 12;
const VISIBLE_CHARS = 1200;

/** Kürzt eine lange Ausgabe auf ihr Ende; dort steht meist, worauf es ankommt. */
export function shorten(output: string): { text: string; hidden: boolean } {
  const lines = output.split('\n').slice(-VISIBLE_LINES).join('\n');
  const text = lines.slice(-VISIBLE_CHARS);
  return { text, hidden: text.length < output.length };
}

/** Was nach dem Leeren noch zu sehen ist: alles, was später begann oder noch läuft. */
export function visibleRecords<R extends { startedAt: string; result: unknown }>(
  records: readonly R[],
  clearedAt: string | null,
): R[] {
  return records.filter(
    ({ startedAt, result }) => !clearedAt || startedAt > clearedAt || result === null,
  );
}

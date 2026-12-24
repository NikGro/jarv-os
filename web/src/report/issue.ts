const NEW_ISSUE = 'https://github.com/NikGro/jarv-os/issues/new';
/** GitHub nimmt nur Adressen bis etwa 8 KB an. */
const MAX_URL = 7500;

export interface Report {
  text: string;
  /** Versionen und Umgebung, eine Angabe je Zeile. */
  facts: readonly string[];
  /** Zeilen des Protokolls, die jüngste zuletzt. */
  log: readonly string[];
}

/** Die Adresse eines vorausgefüllten Issues. Ist das Protokoll zu lang, fehlen die ältesten Zeilen. */
export function issueUrl({ text, facts, log }: Report): string {
  const description = text.trim();
  const title = (description.split('\n')[0] ?? '').slice(0, 80);
  const build = (shown: string, lines: readonly string[]) => {
    const debug = [...facts, ...(lines.length ? ['', ...lines] : [])].join('\n');
    const body = debug
      ? `${shown}\n\n<details><summary>Debug</summary>\n\n~~~text\n${debug}\n~~~\n\n</details>`
      : shown;
    return `${NEW_ISSUE}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  };
  let first = 0;
  while (first < log.length && build(description, log.slice(first)).length > MAX_URL) first++;
  return build(description, log.slice(first));
}

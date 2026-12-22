import type { MessageAttachment } from '@jarvos/schema';

export type ReplySegment =
  { kind: 'text'; text: string } | { kind: 'attachments'; ids: [string, ...string[]] };

/**
 * Teilt eine Antwort dort, wo der Agent etwas angehängt hat, damit der Verlauf in der
 * Reihenfolge steht, in der er entstand. Geschnitten wird am nächsten Zeilenende; so bleibt
 * kein Wort und kein Absatz zerteilt.
 */
export function replySegments(
  text: string,
  attachments: readonly MessageAttachment[],
): ReplySegment[] {
  const segments: ReplySegment[] = [];
  const addText = (part: string) => {
    if (part.trim()) segments.push({ kind: 'text', text: part });
  };
  let from = 0;
  const end = (at: number | null) => {
    const line = at === null ? -1 : text.indexOf('\n', at);
    return line < 0 ? text.length : line;
  };
  for (const { id, at } of attachments.toSorted((a, b) => end(a.at) - end(b.at))) {
    addText(text.slice(from, end(at)));
    from = end(at);
    const last = segments.at(-1);
    if (last?.kind === 'attachments') last.ids.push(id);
    else segments.push({ kind: 'attachments', ids: [id] });
  }
  addText(text.slice(from));
  return segments;
}

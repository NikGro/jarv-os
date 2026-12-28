import { uiBlocksToText, type JarvObject, type ObjectMap } from '@jarvos/schema';
import { objectsOfKind } from './client.js';

/** So lang wird der Text einer Mitteilung höchstens. */
const PREVIEW_LENGTH = 240;
/** So lange gilt eine Antwort als frisch genug, um sie als Mitteilung zu zeigen. */
const FRESH_MS = 2 * 60_000;

/** Antworten, mit denen Jarv sich von selbst meldet, die neuesten zuerst. */
export function announcementsOf(objects: ObjectMap): JarvObject<'message'>[] {
  return objectsOfKind(objects, 'message')
    .filter((m) => m.data.announce)
    .reverse();
}

/** Ob ein Gerät die Antwort noch melden soll; so meldet es nach dem Verbinden keine alten. */
export function isFresh(message: JarvObject<'message'>, now: Date): boolean {
  return now.getTime() - new Date(message.updatedAt).getTime() < FRESH_MS;
}

export function newsPreview(
  data: Pick<
    JarvObject<'message'>['data'],
    'text' | 'notificationStart' | 'fileRequest' | 'fileRequestIgnored'
  >,
  seen = 0,
) {
  const offset = seen < data.text.length ? seen : 0;
  const latest = data.text.slice(Math.max(data.notificationStart ?? 0, offset));
  return previewText(latest) || (data.fileRequestIgnored ? '' : (data.fileRequest ?? ''));
}

/** Macht aus einer Markdown-Antwort einen kurzen Text für eine Mitteilung. */
export function previewText(markdown: string): string {
  const text = uiBlocksToText(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1).trimEnd()}…` : text;
}

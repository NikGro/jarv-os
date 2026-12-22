import type { IncomingMessage } from 'node:http';

/**
 * Liest den Inhalt einer Anfrage; `null`, wenn er größer als `limit` ist. Auch dann wird bis
 * zum Ende gelesen, sonst bliebe die Verbindung für die nächste Anfrage blockiert.
 */
export async function readBody(request: IncomingMessage, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  return size <= limit ? Buffer.concat(chunks) : null;
}

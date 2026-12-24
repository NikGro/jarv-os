import { appendFile, readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { z } from 'zod';

export const REPORTS_PATH = '/reports';
const MAX_BYTES = 128 * 1024;
const HOUR = 60 * 60_000;

const Report = z.object({
  text: z.string().trim().min(1).max(4000),
  contact: z.string().trim().max(200).default(''),
  debug: z.string().max(50_000).default(''),
});
type Report = z.infer<typeof Report>;

export interface ReportOptions {
  /** Hier liegt `github-token`, und hier sammelt `kontakte.txt`, wie man Meldende erreicht. */
  directory: string;
  /** `owner/name` des Repositorys, in dem die Issues entstehen. */
  repository: string;
  /** Die Adresse der GitHub-API; für Tests. */
  api?: string;
  /** So viele Berichte nimmt der Server je Adresse in der Stunde und insgesamt am Tag an. */
  perAddress?: number;
  perDay?: number;
}

/**
 * Fremder Text bleibt Text: Er benachrichtigt niemanden, verweist auf kein anderes Issue und
 * bindet weder Bilder noch HTML ein.
 */
function plain(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/[\\`*_[\]!|~]/g, '\\$&')
    .replace(/[@#]/g, '$&\u200b');
}

function issueOf({ text, contact, debug }: Report): { title: string; body: string } {
  const title = (text.split('\n')[0] ?? '').slice(0, 80).replace(/[@#]/g, '$&\u200b');
  const parts = [plain(text)];
  if (contact) parts.push('Eine Kontaktmöglichkeit liegt auf dem Projekt-Server.');
  if (debug) {
    // Ein längerer Zaun als jeder im Text, damit niemand aus ihm ausbricht.
    const longest = Math.max(2, ...(debug.match(/`+/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(longest + 1);
    parts.push(
      `<details><summary>Debug-Daten</summary>\n\n${fence}text\n${debug}\n${fence}\n\n</details>`,
    );
  }
  return { title, body: parts.join('\n\n') };
}

async function read(request: IncomingMessage): Promise<Report | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  try {
    return Report.parse(JSON.parse(Buffer.concat(chunks).toString()));
  } catch {
    return null;
  }
}

/**
 * Trägt Fehlerberichte der Geräte als Issue ein, mit dem GitHub-Zugang des Projekts. Issues sind
 * öffentlich; die Kontaktmöglichkeit bleibt deshalb auf diesem Server.
 */
export function createReports({
  directory,
  repository,
  api = 'https://api.github.com',
  perAddress = 5,
  perDay = 50,
}: ReportOptions) {
  /** Angenommene Berichte des letzten Tages. */
  let recent: { address: string; at: number }[] = [];

  function allowed(address: string): boolean {
    const now = Date.now();
    recent = recent.filter(({ at }) => now - at < 24 * HOUR);
    const own = recent.filter((entry) => entry.address === address && now - entry.at < HOUR);
    if (recent.length >= perDay || own.length >= perAddress) return false;
    recent.push({ address, at: now });
    return true;
  }

  async function create(report: Report): Promise<{ status: number; body: object }> {
    const token = await readFile(join(directory, 'github-token'), 'utf8').catch(() => '');
    if (!token.trim()) return { status: 503, body: {} };
    const response = await fetch(`${api}/repos/${repository}/issues`, {
      method: 'POST',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token.trim()}`,
        'user-agent': 'jarv-os-relay',
      },
      body: JSON.stringify(issueOf(report)),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`GitHub antwortet mit ${String(response.status)}`);
    const { number, html_url: url } = z
      .object({ number: z.number(), html_url: z.url() })
      .parse(await response.json());
    if (report.contact) {
      const line = `#${String(number)} ${report.contact.replace(/\s+/g, ' ')}\n`;
      await appendFile(join(directory, 'kontakte.txt'), line).catch((error: unknown) => {
        console.error('Kontakt nicht gespeichert', error);
      });
    }
    return { status: 201, body: { number, url } };
  }

  return async (
    request: IncomingMessage,
    response: ServerResponse,
    address: string,
  ): Promise<void> => {
    const reply = (status: number, body: object = {}) => {
      response
        .writeHead(status, { 'content-type': 'application/json', connection: 'close' })
        .end(JSON.stringify(body));
    };
    if (request.method !== 'POST') {
      reply(405);
      return;
    }
    try {
      const report = await read(request);
      if (!report) reply(400);
      else if (!allowed(address)) reply(429);
      else {
        const { status, body } = await create(report);
        reply(status, body);
      }
    } catch (error) {
      console.error('Bericht nicht eingetragen', error);
      reply(502);
    }
  };
}

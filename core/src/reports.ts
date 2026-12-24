import type { RpcParams, RpcResults } from '@jarvos/schema';
import { z } from 'zod';

/** Warum ein Bericht nicht ankam, verständlich für die Person. */
export class ReportError extends Error {}

const problems: Record<number, string> = {
  429: 'Gerade sind zu viele Berichte eingegangen. Versuch es später noch einmal.',
  503: 'Der Projekt-Server nimmt noch keine Berichte an.',
};

/** Gibt einen Fehlerbericht an den Projekt-Server, der ihn als Issue auf GitHub einträgt. */
export async function sendReport(
  relayUrl: string | undefined,
  { text, contact, debug }: RpcParams<'report.send'>,
): Promise<RpcResults['report.send']> {
  if (!relayUrl) throw new ReportError('Dieses Jarv-OS ist mit keinem Projekt-Server verbunden.');
  let response: Response;
  try {
    response = await fetch(new URL('/reports', relayUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, contact, debug }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ReportError('Der Projekt-Server ist nicht erreichbar.');
  }
  if (!response.ok)
    throw new ReportError(problems[response.status] ?? 'Der Bericht ließ sich nicht eintragen.');
  return z.object({ url: z.url({ protocol: /^https$/ }) }).parse(await response.json());
}

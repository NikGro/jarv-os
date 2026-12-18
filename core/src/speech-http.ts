import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  SPEECH_MAX_BYTES,
  SPEECH_SYNTHESIZE_PATH,
  SPEECH_TEXT_LIMIT,
  SPEECH_TRANSCRIBE_PATH,
  SynthesizeRequest,
  type TranscribeResponse,
} from '@jarvos/schema';
import type { Access } from './access.js';
import { authenticate } from './auth.js';
import { SpeechError, type Speech } from './speech.js';

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

/**
 * Diktat und Vorlesen über die Sprach-Pipeline auf dem Gerät. Audio ist binär und groß,
 * deshalb läuft es über HTTP statt über den Sync; die Anmeldung ist dieselbe.
 */
export function handleSpeech(
  speech: Speech,
  access: Access,
  request: IncomingMessage,
  response: ServerResponse,
): boolean {
  const url = new URL(request.url ?? '/', 'http://jarvos');
  if (url.pathname !== SPEECH_TRANSCRIBE_PATH && url.pathname !== SPEECH_SYNTHESIZE_PATH) {
    return false;
  }
  if (request.method !== 'POST') {
    response.writeHead(405).end();
    return true;
  }
  if (!authenticate(access, request)) {
    sendJson(response, 401, { error: 'Nicht angemeldet.' });
    return true;
  }
  const transcribing = url.pathname === SPEECH_TRANSCRIBE_PATH;
  void (async () => {
    const body = await readBody(request, transcribing ? SPEECH_MAX_BYTES : SPEECH_TEXT_LIMIT * 4);
    if (body === null) {
      sendJson(response, 413, { error: 'Zu groß.' });
      return;
    }
    if (transcribing) {
      const text = await speech.transcribe(body, url.searchParams.get('language') ?? 'en');
      sendJson(response, 200, { text } satisfies TranscribeResponse);
      return;
    }
    let parsed: ReturnType<typeof SynthesizeRequest.safeParse>;
    try {
      parsed = SynthesizeRequest.safeParse(JSON.parse(body.toString('utf8')));
    } catch {
      sendJson(response, 400, { error: 'Ungültiges JSON.' });
      return;
    }
    if (!parsed.success) {
      sendJson(response, 400, { error: 'Ungültige Anfrage.' });
      return;
    }
    const { text, language, voice } = parsed.data;
    const audio = await speech.synthesize(text, language, voice);
    response.writeHead(200, { 'content-type': 'audio/wav', 'content-length': audio.length });
    response.end(audio);
  })().catch((error: unknown) => {
    if (response.headersSent) return;
    if (error instanceof SpeechError) {
      sendJson(response, 503, { error: error.message });
    } else {
      console.error('Sprachdienst fehlgeschlagen', error);
      sendJson(response, 500, { error: 'Interner Fehler' });
    }
  });
  return true;
}

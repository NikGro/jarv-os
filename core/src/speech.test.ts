import { mkdtempSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer as createTcpServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SPEECH_SYNTHESIZE_PATH, SPEECH_TRANSCRIBE_PATH } from '@jarvos/schema';
import { afterEach, describe, expect, it } from 'vitest';
import { Access } from './access.js';
import { createCoreServer } from './server.js';
import { Speech } from './speech.js';
import { Store } from './store.js';
import { encodeEvent, EventReader } from './wyoming.js';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Ein Wyoming-Dienst, der wie Whisper und Piper zugleich antwortet. */
async function fakeWyoming(): Promise<string> {
  const server = createTcpServer((socket) => {
    const reader = new EventReader();
    let audio = 0;
    let language = '';
    // Antworten kommen bewusst in kleinen Stücken, wie über ein echtes Netz.
    const send = (type: string, data: Record<string, unknown>, payload?: Buffer) => {
      const bytes = encodeEvent({ type, data, payload });
      for (let i = 0; i < bytes.length; i += 7) socket.write(bytes.subarray(i, i + 7));
    };
    socket.on('data', (chunk: Buffer) => {
      for (const event of reader.push(chunk)) {
        if (event.type === 'describe') send('info', { asr: [], tts: [] });
        if (event.type === 'transcribe') language = String(event.data.language);
        if (event.type === 'audio-chunk') audio += event.payload?.length ?? 0;
        if (event.type === 'audio-stop')
          send('transcript', { text: ` ${String(audio)} ${language} ` });
        if (event.type === 'synthesize') {
          const voice = (event.data.voice as { name?: string } | undefined)?.name ?? '';
          send('audio-start', { rate: 22050, width: 2, channels: 1 });
          send('audio-chunk', { rate: 22050, width: 2, channels: 1 }, Buffer.from(voice));
          send('audio-chunk', { rate: 22050, width: 2, channels: 1 }, Buffer.alloc(10));
          send('audio-stop', {});
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
  );
  return `tcp://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

describe('Sprach-Pipeline', () => {
  it('erkennt Text und liest vor über das Wyoming-Protokoll', async () => {
    const url = await fakeWyoming();
    const speech = new Speech({ recognitionUrl: url, synthesisUrl: url });
    expect(await speech.status()).toEqual({ recognition: 'online', synthesis: 'online' });
    // Drei Sekunden Audio gehen in drei Stücken hin und kommen vollständig an.
    expect(await speech.transcribe(Buffer.alloc(96_000), 'de-DE')).toBe('96000 de');

    const audio = await speech.synthesize('Hallo', 'de');
    expect(audio.subarray(0, 4).toString()).toBe('RIFF');
    expect(audio.readUInt32LE(24)).toBe(22050);
    expect(audio.subarray(44, 44 + 'de_DE-thorsten-high'.length).toString()).toBe(
      'de_DE-thorsten-high',
    );
    expect(audio.length).toBe(44 + 'de_DE-thorsten-high'.length + 10);
    const clear = await speech.synthesize('Hallo', 'de-DE', 'clear');
    expect(clear.subarray(44, 44 + 'de_DE-kerstin-medium'.length).toString()).toBe(
      'de_DE-kerstin-medium',
    );
    expect((await speech.synthesize('Hallo', 'de', 'bright')).subarray(44).toString()).toContain(
      'de_DE-thorsten_emotional-medium',
    );
    expect((await speech.synthesize('Hallo', 'de', 'deep')).subarray(44).toString()).toContain(
      'de_DE-thorsten-medium',
    );
    const deep = await speech.synthesize('Hello', 'en-GB', 'deep');
    expect(deep.subarray(44).toString('utf8', 0, 17)).toBe('en_GB-alan-medium');
  });

  it('meldet fehlende und nicht erreichbare Dienste', async () => {
    const speech = new Speech({ recognitionUrl: 'tcp://127.0.0.1:9' });
    expect(await speech.status()).toEqual({ recognition: 'offline', synthesis: 'missing' });
    await expect(speech.synthesize('Hallo', 'de')).rejects.toThrow('nicht eingerichtet');
    await expect(speech.transcribe(Buffer.alloc(10), 'de')).rejects.toThrow('antwortet nicht');
  });

  it('bietet Diktat und Vorlesen nur angemeldeten Geräten an', async () => {
    const url = await fakeWyoming();
    const access = new Access(join(mkdtempSync(join(tmpdir(), 'jarvos-')), 'geheim'));
    const token = await access.setup('anna', 'richtig-geheim', { kind: 'app', name: 'Test' });
    const store = new Store(':memory:');
    cleanups.push(() => {
      store.close();
    });
    const server: Server = createCoreServer(store, access, {
      speech: new Speech({ recognitionUrl: url, synthesisUrl: url }),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanups.push(
      () =>
        new Promise<void>((resolve) =>
          server.close(() => {
            resolve();
          }),
        ),
    );
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const auth = { authorization: `Bearer ${token}` };

    const anonymous = await fetch(`${origin}${SPEECH_TRANSCRIBE_PATH}`, {
      method: 'POST',
      body: new Uint8Array(4),
    });
    expect(anonymous.status).toBe(401);

    const transcript = await fetch(`${origin}${SPEECH_TRANSCRIBE_PATH}?language=en`, {
      method: 'POST',
      headers: auth,
      body: new Uint8Array(3200),
    });
    expect(await transcript.json()).toEqual({ text: '3200 en' });

    const spoken = await fetch(`${origin}${SPEECH_SYNTHESIZE_PATH}`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Hello', language: 'en', voice: 'clear' }),
    });
    expect(spoken.headers.get('content-type')).toBe('audio/wav');
    expect((await spoken.arrayBuffer()).byteLength).toBe(44 + 'en_US-lessac-medium'.length + 10);

    const invalid = await fetch(`${origin}${SPEECH_SYNTHESIZE_PATH}`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ text: '' }),
    });
    expect(invalid.status).toBe(400);
  });
});

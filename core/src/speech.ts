import { SPEECH_SAMPLE_RATE, type CreatureVoice, type SpeechStatus } from '@jarvos/schema';
import { exchange, WyomingError, type WyomingEvent } from './wyoming.js';

/** Fehler des Sprachdienstes, deren Text der Nutzer sehen darf. */
export class SpeechError extends Error {}

/** Wie lange Whisper und Piper höchstens rechnen dürfen. */
const TIMEOUT_MS = 120_000;
/** Audio geht in Stücken von einer Sekunde an Whisper. */
const CHUNK_BYTES = SPEECH_SAMPLE_RATE * 2;

/**
 * Piper-Stimmen je Stimme des Wesens und Sprache; Piper lädt eine Stimme beim ersten Gebrauch.
 * Andere Sprachen nutzen die Standardstimme des Dienstes.
 */
const voices: Record<CreatureVoice, Record<string, string>> = {
  warm: { de: 'de_DE-thorsten-high', en: 'en_US-ryan-medium' },
  clear: { de: 'de_DE-kerstin-medium', en: 'en_US-lessac-medium' },
  bright: { de: 'de_DE-thorsten_emotional-medium', en: 'en_US-amy-medium' },
  deep: { de: 'de_DE-thorsten-medium', en: 'en_GB-alan-medium' },
};

export interface SpeechOptions {
  /** Whisper, z. B. `tcp://whisper:10300`. */
  recognitionUrl?: string | undefined;
  /** Piper, z. B. `tcp://piper:10200`. */
  synthesisUrl?: string | undefined;
}

const format = { rate: SPEECH_SAMPLE_RATE, width: 2, channels: 1 };

/** Baut aus rohem PCM eine WAV-Datei, die jeder Browser abspielt. */
export function wav(pcm: Buffer, rate: number, width: number, channels: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * width * channels, 28);
  header.writeUInt16LE(width * channels, 32);
  header.writeUInt16LE(width * 8, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Nur das Sprachkürzel, z. B. `de` aus `de-DE`. */
function baseLanguage(language: string): string {
  return language.split(/[-_]/)[0]?.toLowerCase() ?? language;
}

/**
 * Die Sprach-Pipeline auf dem Gerät: Whisper hört zu, Piper liest vor. Beide laufen als
 * eigene Dienste und sprechen das Wyoming-Protokoll von Home Assistant.
 */
export class Speech {
  constructor(private readonly options: SpeechOptions) {}

  async status(): Promise<SpeechStatus> {
    const probe = async (url: string | undefined) => {
      if (!url) return 'missing' as const;
      try {
        await exchange(url, [{ type: 'describe', data: {} }], (e) => e.type === 'info', 3000);
        return 'online' as const;
      } catch {
        return 'offline' as const;
      }
    };
    const [recognition, synthesis] = await Promise.all([
      probe(this.options.recognitionUrl),
      probe(this.options.synthesisUrl),
    ]);
    return { recognition, synthesis };
  }

  /** Erkennt Text in PCM-Audio (16 kHz, 16 Bit, mono). */
  async transcribe(pcm: Buffer, language: string): Promise<string> {
    const url = this.#require(this.options.recognitionUrl);
    const events: WyomingEvent[] = [
      { type: 'transcribe', data: { language: baseLanguage(language) } },
      { type: 'audio-start', data: format },
    ];
    for (let offset = 0; offset < pcm.length; offset += CHUNK_BYTES) {
      events.push({
        type: 'audio-chunk',
        data: format,
        payload: pcm.subarray(offset, offset + CHUNK_BYTES),
      });
    }
    events.push({ type: 'audio-stop', data: {} });
    const received = await this.#run(url, events, (e) => e.type === 'transcript');
    const transcript = received.at(-1)?.data.text;
    return typeof transcript === 'string' ? transcript.trim() : '';
  }

  /** Liest Text vor und liefert eine WAV-Datei. */
  async synthesize(text: string, language: string, voice: CreatureVoice = 'warm'): Promise<Buffer> {
    const url = this.#require(this.options.synthesisUrl);
    const name = voices[voice][baseLanguage(language)];
    const received = await this.#run(
      url,
      [
        {
          type: 'synthesize',
          data: {
            text,
            ...(name
              ? {
                  voice: {
                    name,
                    ...(name === 'de_DE-thorsten_emotional-medium' ? { speaker: 'amused' } : {}),
                  },
                }
              : {}),
          },
        },
      ],
      (e) => e.type === 'audio-stop',
    );
    const start = received.find((e) => e.type === 'audio-start')?.data ?? {};
    const pcm = Buffer.concat(
      received.flatMap((e) => (e.type === 'audio-chunk' && e.payload ? [e.payload] : [])),
    );
    const number = (value: unknown, fallback: number) =>
      typeof value === 'number' ? value : fallback;
    return wav(pcm, number(start.rate, 22_050), number(start.width, 2), number(start.channels, 1));
  }

  #require(url: string | undefined): string {
    if (!url) throw new SpeechError('Die Sprach-Pipeline auf dem Gerät ist nicht eingerichtet.');
    return url;
  }

  async #run(
    url: string,
    events: WyomingEvent[],
    done: (event: WyomingEvent) => boolean,
  ): Promise<WyomingEvent[]> {
    try {
      return await exchange(url, events, done, TIMEOUT_MS);
    } catch (error) {
      if (error instanceof WyomingError) {
        throw new SpeechError(`Der Sprachdienst antwortet nicht (${error.message}).`);
      }
      throw error;
    }
  }
}

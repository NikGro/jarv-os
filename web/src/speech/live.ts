import { SPEECH_MAX_BYTES, SPEECH_SAMPLE_RATE } from '@jarvos/schema';
import { concat, toPcm16 } from './pcm';

type Recognize = (pcm: Int16Array<ArrayBuffer>) => Promise<string>;

/**
 * Whisper liefert je Anfrage einen vollständigen Text. Nur an Sprechpausen teilen.
 * Ohne Pause bleibt die Vorschau vorläufig und wird beim Stoppen ersetzt.
 * Höchstens eine Anfrage gleichzeitig, keine Warteschlange alter Vorschauen.
 */
export class LiveTranscript {
  readonly #chunks: Float32Array[] = [];
  #rate = 0;
  #samples = 0;
  #lastSound = 0;
  #lastSignal = 0;
  #from = 0;
  #fromSample = 0;
  #confirmed = '';
  #pending: Promise<void> | undefined;
  #next = 3;
  #failed = false;
  #stopping = false;

  constructor(
    private readonly signal: AbortSignal,
    private readonly recognize: Recognize,
    private readonly preview: (text: string) => void,
  ) {}

  push(chunk: Float32Array, rate: number, rms: number) {
    if (this.signal.aborted || this.#stopping) return;
    if (this.#samples + chunk.length > (rate * SPEECH_MAX_BYTES) / 2 / SPEECH_SAMPLE_RATE)
      return 'limit';
    this.#rate = rate;
    this.#samples += chunk.length;
    this.#chunks.push(chunk);
    const now = this.#samples / rate;
    if (rms > 0.008) this.#lastSound = now;
    if (rms > 0.003) this.#lastSignal = now;
    if (this.#pending || this.#failed || this.#lastSound <= this.#fromSample / rate) return;
    const duration = now - this.#fromSample / rate;
    const pause = duration >= 1.5 && now - this.#lastSound >= 0.42;
    if (!pause && (now < this.#next || now - this.#lastSound > 0.2)) return;

    const end = this.#chunks.length;
    const samples = this.#samples;
    // Bei langen Sätzen höchstens die letzten acht Sekunden für die Vorschau auswerten.
    const short = !pause && duration > 8;
    const start = short
      ? Math.max(this.#from, end - Math.ceil((rate * 8) / chunk.length))
      : this.#from;
    const pcm = this.#audio(start);
    this.#pending = this.recognize(pcm)
      .then((result) => {
        if (this.signal.aborted) return;
        if (!result.trim()) {
          if (pause) this.#failed = true;
          return;
        }
        const text = [this.#confirmed, short ? '…' : '', result.trim()].filter(Boolean).join(' ');
        if (pause || (!short && this.#stopping && this.#lastSignal <= samples / rate)) {
          this.#confirmed = text;
          this.#from = end;
          this.#fromSample = samples;
        }
        if (!this.#stopping) this.preview(text);
      })
      .catch(() => {
        this.#failed = true;
      })
      .finally(() => {
        this.#next = this.#samples / rate + (pause ? 3 : 5);
        this.#pending = undefined;
      });
  }

  #audio(from: number) {
    return toPcm16(concat(this.#chunks.slice(from)), this.#rate);
  }

  async finish() {
    this.#stopping = true;
    await this.#pending;
    this.signal.throwIfAborted();
    if (!this.#rate || this.#samples <= this.#rate / 4) return '';
    if (this.#failed || !this.#from) return this.recognize(this.#audio(0));
    if (this.#lastSignal <= this.#fromSample / this.#rate) return this.#confirmed;
    const tail = this.#audio(this.#from);
    if (tail.length > SPEECH_SAMPLE_RATE / 4) {
      const text = await this.recognize(tail);
      if (text.trim()) return this.#confirmed + ' ' + text.trim();
    }
    // Ein zu kurzer oder unverständlicher Rest könnte ein wichtiges Wort sein.
    this.signal.throwIfAborted();
    return this.recognize(this.#audio(0));
  }
}

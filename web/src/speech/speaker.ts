import { SPEECH_SYNTHESIZE_PATH, SPEECH_TEXT_LIMIT, type SpeechEngine } from '@jarvos/schema';
import { speakableText, speechLocale } from '@/speech/text';

export interface SpeakerError {
  id: string;
  message: string;
}

/**
 * Liest jeweils eine Nachricht vor, über die Pipeline auf dem Gerät oder die Stimme des
 * Browsers. Beginnt eine neue, endet die alte.
 */
class Speaker {
  #speaking: string | null = null;
  #audio: HTMLAudioElement | null = null;
  #abort: AbortController | null = null;
  #error: SpeakerError | null = null;
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Die Nachricht, die gerade vorgelesen wird. */
  readonly speaking = (): string | null => this.#speaking;
  /** Warum das Vorlesen zuletzt scheiterte; `unsupported`, wenn der Browser es nicht kann. */
  readonly error = (): SpeakerError | null => this.#error;

  #set(id: string | null, error: SpeakerError | null = null): void {
    this.#speaking = id;
    this.#error = error;
    for (const listener of this.#listeners) listener();
  }

  stop(): void {
    this.#abort?.abort();
    this.#abort = null;
    if (this.#audio) {
      this.#audio.pause();
      URL.revokeObjectURL(this.#audio.src);
      this.#audio = null;
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.#set(null);
  }

  async speak(id: string, markdown: string, engine: SpeechEngine, locale: string): Promise<void> {
    this.stop();
    const text = speakableText(markdown).slice(0, SPEECH_TEXT_LIMIT);
    if (!text) return;
    this.#set(id);
    if (engine === 'device') {
      this.#speakOnDevice(id, text, locale);
      return;
    }
    const abort = new AbortController();
    this.#abort = abort;
    try {
      const response = await fetch(SPEECH_SYNTHESIZE_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, language: locale }),
        signal: abort.signal,
      });
      if (!response.ok) {
        const { error } = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(error ?? response.statusText);
      }
      const audio = new Audio(URL.createObjectURL(await response.blob()));
      this.#audio = audio;
      audio.onended = () => {
        if (this.#audio === audio) this.stop();
      };
      await audio.play();
    } catch (error) {
      if (abort.signal.aborted) return;
      this.stop();
      this.#set(null, { id, message: error instanceof Error ? error.message : String(error) });
    }
  }

  #speakOnDevice(id: string, text: string, locale: string): void {
    if (!('speechSynthesis' in window)) {
      this.#set(null, { id, message: 'unsupported' });
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLocale(locale);
    utterance.onend = () => {
      if (this.#speaking === id) this.#set(null);
    };
    speechSynthesis.speak(utterance);
  }
}

export const speaker = new Speaker();

import {
  SPEECH_SYNTHESIZE_PATH,
  SPEECH_TEXT_LIMIT,
  type CreatureVoice,
  type SpeechEngine,
} from '@jarvos/schema';
import { speakableText, speechLocale } from '@/speech/text';

export interface SpeakerError {
  id: string;
  message: string;
}

/** Was gerade vorgelesen wird: Die Stimme wird erzeugt, sie spricht, oder sie pausiert. */
export interface Speaking {
  id: string;
  phase: 'loading' | 'playing' | 'paused';
}

export interface SpeakOptions {
  engine: SpeechEngine;
  locale: string;
  voice?: CreatureVoice | undefined;
}

/** Die wählbaren Geschwindigkeiten; die Wahl gilt auf diesem Gerät. */
export const SPEECH_RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];
const RATE_KEY = 'jarvos.speech.rate';

function storedRate(): SpeechRate {
  const stored = Number(localStorage.getItem(RATE_KEY));
  return SPEECH_RATES.find((rate) => rate === stored) ?? 1;
}

/**
 * Liest jeweils eine Nachricht vor, über die Pipeline auf dem Gerät oder die Stimme des
 * Browsers. Beginnt eine neue, endet die alte.
 */
class Speaker {
  #speaking: Speaking | null = null;
  #audio: HTMLAudioElement | null = null;
  #abort: AbortController | null = null;
  #error: SpeakerError | null = null;
  #rate: SpeechRate = storedRate();
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Die Nachricht, die gerade vorgelesen wird, und wie weit es ist. */
  readonly speaking = (): Speaking | null => this.#speaking;
  /** Warum das Vorlesen zuletzt scheiterte; `unsupported`, wenn der Browser es nicht kann. */
  readonly error = (): SpeakerError | null => this.#error;
  readonly rate = (): SpeechRate => this.#rate;

  #notify(): void {
    for (const listener of this.#listeners) listener();
  }

  #set(speaking: Speaking | null, error: SpeakerError | null = null): void {
    this.#speaking = speaking;
    this.#error = error;
    this.#notify();
  }

  #phase(id: string, phase: Speaking['phase']): void {
    if (this.#speaking?.id === id) this.#set({ id, phase });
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

  pause(): void {
    if (this.#speaking?.phase !== 'playing') return;
    if (this.#audio) this.#audio.pause();
    else speechSynthesis.pause();
    this.#phase(this.#speaking.id, 'paused');
  }

  resume(): void {
    if (this.#speaking?.phase !== 'paused') return;
    if (this.#audio) void this.#audio.play();
    else speechSynthesis.resume();
    this.#phase(this.#speaking.id, 'playing');
  }

  /** Neue Geschwindigkeit; bei der Stimme von Jarv-OS sofort, im Browser ab der nächsten. */
  setRate(rate: SpeechRate): void {
    this.#rate = rate;
    localStorage.setItem(RATE_KEY, String(rate));
    if (this.#audio) this.#audio.playbackRate = rate;
    this.#notify();
  }

  async speak(
    id: string,
    markdown: string,
    { engine, locale, voice }: SpeakOptions,
  ): Promise<void> {
    this.stop();
    const text = speakableText(markdown).slice(0, SPEECH_TEXT_LIMIT);
    if (!text) return;
    if (engine === 'device') {
      this.#speakOnDevice(id, text, locale);
      return;
    }
    this.#set({ id, phase: 'loading' });
    const abort = new AbortController();
    this.#abort = abort;
    try {
      const response = await fetch(SPEECH_SYNTHESIZE_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, language: locale, voice }),
        signal: abort.signal,
      });
      if (!response.ok) {
        const { error } = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(error ?? response.statusText);
      }
      const audio = new Audio(URL.createObjectURL(await response.blob()));
      audio.playbackRate = this.#rate;
      this.#audio = audio;
      audio.onended = () => {
        if (this.#audio === audio) this.stop();
      };
      await audio.play();
      this.#phase(id, 'playing');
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
    utterance.rate = this.#rate;
    utterance.onend = () => {
      if (this.#speaking?.id === id) this.#set(null);
    };
    this.#set({ id, phase: 'playing' });
    speechSynthesis.speak(utterance);
  }
}

export const speaker = new Speaker();

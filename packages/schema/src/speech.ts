import { z } from 'zod';

/** HTTP-Pfade des Sprachdienstes im Core. */
export const SPEECH_TRANSCRIBE_PATH = '/speech/transcribe';
export const SPEECH_SYNTHESIZE_PATH = '/speech/synthesize';

/** Audio für die Spracherkennung: 16 kHz, 16 Bit, mono, ohne Kopf (PCM s16le). */
export const SPEECH_SAMPLE_RATE = 16_000;
/** Längstes Diktat: fünf Minuten Audio. */
export const SPEECH_MAX_BYTES = SPEECH_SAMPLE_RATE * 2 * 60 * 5;
/** Längster Text zum Vorlesen. */
export const SPEECH_TEXT_LIMIT = 5000;

/**
 * Wer zuhört und vorliest: `local` ist die Pipeline auf dem Jarv-OS-Gerät (Whisper und
 * Piper), `device` die Spracherkennung und -ausgabe von Browser oder Handy.
 */
export const SpeechEngine = z.enum(['local', 'device']);
export type SpeechEngine = z.infer<typeof SpeechEngine>;

export const SynthesizeRequest = z.object({
  text: z.string().min(1).max(SPEECH_TEXT_LIMIT),
  /** Sprache des Textes als BCP-47-Kürzel, z. B. `de`. */
  language: z.string().min(2).max(20),
});
export type SynthesizeRequest = z.infer<typeof SynthesizeRequest>;

export interface TranscribeResponse {
  text: string;
}

/** Ob die Dienste der lokalen Pipeline erreichbar sind. */
export interface SpeechStatus {
  recognition: 'online' | 'offline' | 'missing';
  synthesis: 'online' | 'offline' | 'missing';
}

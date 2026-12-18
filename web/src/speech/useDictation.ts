import { SPEECH_SAMPLE_RATE, SPEECH_TRANSCRIBE_PATH, type SpeechEngine } from '@jarvos/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserRecognition, joinResults, type BrowserRecognition } from '@/speech/recognition';
import { record, type Recording } from '@/speech/recorder';
import { speechLocale } from '@/speech/text';

export type DictationState = 'idle' | 'listening' | 'transcribing';

/** Warum das Diktat hier nicht geht; `null`, wenn es geht. */
export type DictationBlocker = 'insecure' | 'unsupported' | null;

export function dictationBlocker(engine: SpeechEngine): DictationBlocker {
  // Browser geben das Mikrofon nur über HTTPS oder auf localhost frei.
  if (!window.isSecureContext) return 'insecure';
  if (engine === 'device') return browserRecognition() ? null : 'unsupported';
  return 'mediaDevices' in navigator && 'AudioWorkletNode' in window ? null : 'unsupported';
}

async function transcribe(pcm: Int16Array<ArrayBuffer>, locale: string): Promise<string> {
  const response = await fetch(`${SPEECH_TRANSCRIBE_PATH}?language=${encodeURIComponent(locale)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: pcm,
  });
  const body = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!response.ok) throw new Error(body.error ?? response.statusText);
  return body.text ?? '';
}

/**
 * Diktat für ein Eingabefeld. `onText` bekommt den bisher erkannten Text; beim Gerät
 * schon während des Sprechens, bei der Pipeline auf dem Jarv-OS-Gerät am Ende.
 */
export function useDictation(engine: SpeechEngine, locale: string, onText: (text: string) => void) {
  const [state, setState] = useState<DictationState>('idle');
  const [error, setError] = useState<string | null>(null);
  const recognition = useRef<BrowserRecognition>(null);
  const recording = useRef<Recording>(null);
  const latest = useRef(onText);
  useEffect(() => {
    latest.current = onText;
  });

  const cancel = useCallback(() => {
    recognition.current?.abort();
    recognition.current = null;
    recording.current?.cancel();
    recording.current = null;
    setState('idle');
  }, []);
  useEffect(() => cancel, [cancel]);

  const start = useCallback(async () => {
    setError(null);
    if (engine === 'device') {
      const Recognition = browserRecognition();
      if (!Recognition) return;
      const instance = new Recognition();
      instance.lang = speechLocale(locale);
      instance.continuous = true;
      instance.interimResults = true;
      instance.onresult = (event) => {
        latest.current(joinResults(event.results));
      };
      instance.onerror = (event) => {
        if (event.error !== 'aborted' && event.error !== 'no-speech') setError(event.error);
      };
      instance.onend = () => {
        recognition.current = null;
        setState('idle');
      };
      recognition.current = instance;
      instance.start();
      setState('listening');
      return;
    }
    try {
      recording.current = await record();
      setState('listening');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [engine, locale]);

  const stop = useCallback(async () => {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    const current = recording.current;
    if (!current) return;
    recording.current = null;
    setState('transcribing');
    try {
      const pcm = await current.stop();
      // Unter einer Viertelsekunde war es eher ein Fehlgriff als ein Satz.
      if (pcm.length > SPEECH_SAMPLE_RATE / 4) {
        const text = await transcribe(pcm, locale);
        if (text) latest.current(text);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setState('idle');
    }
  }, [locale]);

  return { state, error, start, stop, cancel };
}

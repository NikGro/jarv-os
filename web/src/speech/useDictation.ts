import { SPEECH_SAMPLE_RATE, SPEECH_TRANSCRIBE_PATH, type SpeechEngine } from '@jarvos/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserRecognition, joinResults, type BrowserRecognition } from '@/speech/recognition';
import { record, type Recording } from '@/speech/recorder';
import { speechLocale } from '@/speech/text';

export type DictationState = 'idle' | 'starting' | 'listening' | 'transcribing';

/** Warum das Diktat hier nicht geht; `null`, wenn es geht. */
export type DictationBlocker = 'insecure' | 'unsupported' | null;

export function dictationBlocker(engine: SpeechEngine): DictationBlocker {
  // Browser geben das Mikrofon nur über HTTPS oder auf localhost frei.
  if (!window.isSecureContext) return 'insecure';
  if (engine === 'device') return browserRecognition() ? null : 'unsupported';
  return 'mediaDevices' in navigator && 'AudioWorkletNode' in window ? null : 'unsupported';
}

async function transcribe(
  pcm: Int16Array<ArrayBuffer>,
  locale: string,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch(`${SPEECH_TRANSCRIBE_PATH}?language=${encodeURIComponent(locale)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: pcm,
    signal,
  });
  const body = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!response.ok) throw new Error(body.error ?? response.statusText);
  return body.text ?? '';
}

interface Session {
  controller: AbortController;
  device?: BrowserRecognition;
  local?: Recording;
  send?: boolean;
}

export function useDictation(
  engine: SpeechEngine,
  locale: string,
  onText: (text: string, send: boolean) => void,
  empty: string,
) {
  const [state, setState] = useState<DictationState>('idle');
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Session | null>(null);
  const level = useRef(0);
  const latest = useRef(onText);
  useEffect(() => {
    latest.current = onText;
  });
  const cancel = useCallback(() => {
    const session = current.current;
    current.current = null;
    session?.controller.abort();
    session?.device?.abort();
    setState('idle');
    setError(null);
  }, []);
  useEffect(() => cancel, [cancel]);

  function finish(session: Session, text: string, failure?: unknown) {
    if (session !== current.current) return;
    current.current = null;
    setState('idle');
    if (failure) {
      setError(
        failure instanceof Error ? failure.message : typeof failure === 'string' ? failure : empty,
      );
      return;
    }
    if (!text.trim()) {
      setError(empty);
      return;
    }
    latest.current(text.trim(), session.send === true);
  }

  async function start() {
    if (current.current) return;
    const session: Session = { controller: new AbortController() };
    current.current = session;
    level.current = 0;
    setError(null);
    setState('starting');
    try {
      if (engine === 'device') {
        const Recognition = browserRecognition();
        if (!Recognition) throw new Error(empty);
        const device = new Recognition();
        session.device = device;
        device.lang = speechLocale(locale);
        device.continuous = true;
        device.interimResults = true;
        let transcript = '';
        device.onresult = (event) => {
          if (current.current !== session) return;
          const text = joinResults(event.results);
          // Web Speech exposes transcription activity but no audio samples.
          level.current = Math.min(1, Math.abs(text.length - transcript.length) / 8);
          transcript = text;
        };
        device.onerror = (event) => {
          finish(session, '', event.error === 'no-speech' ? empty : event.error);
        };
        device.onend = () => {
          finish(session, transcript);
        };
        device.start();
      } else {
        session.local = await record(session.controller.signal, (value) => {
          if (current.current === session) level.current = Math.max(value, level.current);
        });
      }
      if (current.current === session) setState('listening');
    } catch (e) {
      finish(session, '', e);
    }
  }
  async function stop(send: boolean) {
    const session = current.current;
    if (!session || state !== 'listening' || session.send !== undefined) return;
    session.send = send;
    setState('transcribing');
    try {
      if (session.device) {
        session.device.stop();
        return;
      }
      const pcm = await session.local?.stop();
      const signal = session.controller.signal;
      signal.throwIfAborted();
      const text =
        pcm && pcm.length > SPEECH_SAMPLE_RATE / 4 ? await transcribe(pcm, locale, signal) : '';
      finish(session, text);
    } catch (e) {
      finish(session, '', e);
    }
  }
  return { state, error, level, start, stop, cancel };
}

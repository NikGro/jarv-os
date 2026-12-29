import { LiveTranscript } from './live';
import { SPEECH_TRANSCRIBE_PATH, type SpeechEngine } from '@jarvos/schema';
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
  transcript?: LiveTranscript;
  send?: boolean;
}

export function useDictation(
  engine: SpeechEngine,
  locale: string,
  onText: (text: string, send: boolean) => void,
  empty: string,
) {
  const [state, setState] = useState<DictationState>('idle');
  const [preview, setPreview] = useState('');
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
    setPreview('');
    setState('idle');
    setError(null);
  }, []);
  useEffect(() => cancel, [cancel]);

  function finish(session: Session, text: string, failure?: unknown) {
    if (session !== current.current) return;
    current.current = null;
    setPreview('');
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
          setPreview(text);
        };
        device.onerror = (event) => {
          finish(session, '', event.error === 'no-speech' ? empty : event.error);
        };
        device.onend = () => {
          finish(session, transcript);
        };
        device.start();
      } else {
        const signal = session.controller.signal;
        const live = new LiveTranscript(
          signal,
          (pcm) => transcribe(pcm, locale, signal),
          (text) => {
            if (current.current === session) setPreview(text);
          },
        );
        session.transcript = live;
        session.local = await record(signal, (chunk, rate, rms) => {
          if (current.current !== session) return;
          level.current = Math.max(Math.min(1, rms * 6), level.current);
          if (live.push(chunk, rate, rms) === 'limit') void stop(false);
        });
      }
      if (current.current === session) setState('listening');
    } catch (e) {
      finish(session, '', e);
    }
  }
  async function stop(send: boolean) {
    const session = current.current;
    if (!session || (!session.local && !session.device) || session.send !== undefined) return;
    session.send = send;
    setState('transcribing');
    try {
      if (session.device) {
        session.device.stop();
        return;
      }
      await session.local?.stop();
      finish(session, (await session.transcript?.finish()) ?? '');
    } catch (e) {
      finish(session, '', e);
    }
  }
  return { state, error, preview, level, start, stop, cancel };
}

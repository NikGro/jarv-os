import type { JarvObject } from '@jarvos/schema';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { ErrorNote, IconButton } from '../components.js';
import { useI18n } from '../i18n.js';
import { useSettings } from '../settings.js';
import { speaker } from './speaker.js';

function useEngine() {
  return useSettings()?.data.speech ?? { engine: 'local' as const, autoRead: false };
}

/** Vorlesen-Knopf an einer Antwort; ein zweiter Klick hält an. */
export function ReadAloudButton({ id, text }: { id: string; text: string }) {
  const { t, locale } = useI18n();
  const { engine } = useEngine();
  const speaking = useSyncExternalStore(speaker.subscribe, speaker.speaking) === id;
  const error = useSyncExternalStore(speaker.subscribe, speaker.error);
  const failed = error?.id === id ? error.message : null;
  return (
    <>
      <IconButton
        icon={speaking ? 'stop' : 'speaker'}
        label={t(speaking ? 'speech.read.stop' : 'speech.read')}
        pressed={speaking}
        onClick={() => {
          if (speaking) speaker.stop();
          else void speaker.speak(id, text, engine, locale);
        }}
      />
      {failed && (
        <ErrorNote error={failed === 'unsupported' ? t('speech.blocked.unsupported') : failed} />
      )}
    </>
  );
}

/**
 * Liest fertige Antworten von selbst vor, wenn das eingestellt ist. Nur Antworten, die
 * fertig werden, während das Gespräch offen ist; ältere bleiben still.
 */
export function useAutoRead(messages: readonly JarvObject<'message'>[]): void {
  const { locale } = useI18n();
  const { engine, autoRead } = useEngine();
  const streaming = useRef(new Set<string>());
  useEffect(() => {
    for (const message of messages) {
      if (message.data.role !== 'agent') continue;
      if (message.data.status === 'streaming') {
        streaming.current.add(message.id);
      } else if (streaming.current.delete(message.id)) {
        const visible = document.visibilityState === 'visible';
        if (autoRead && visible && message.data.status === 'done' && message.data.text) {
          void speaker.speak(message.id, message.data.text, engine, locale);
        }
      }
    }
  }, [messages, autoRead, engine, locale]);
  useEffect(
    () => () => {
      speaker.stop();
    },
    [],
  );
}

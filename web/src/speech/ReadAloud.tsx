import type { JarvObject } from '@jarvos/schema';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { useI18n } from '@/i18n';
import { useEffectiveSettings } from '@/settings';
import { speaker } from '@/speech/speaker';

function useEngine() {
  return useEffectiveSettings()?.speech ?? { engine: 'local' as const, autoRead: false };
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
        icon={speaking ? Square : Volume2}
        size="icon-sm"
        label={t(speaking ? 'speech.read.stop' : 'speech.read')}
        aria-pressed={speaking}
        className={speaking ? 'text-primary' : undefined}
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

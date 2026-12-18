import type { JarvObject } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Loader2, Pause, Play, Square, Volume2 } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useJarvState } from '@/jarv';
import { useEffectiveSettings } from '@/settings';
import { SPEECH_RATES, speaker, type SpeakOptions, type Speaking } from '@/speech/speaker';

/** Wie vorgelesen wird: wer spricht, in welcher Sprache und mit der Stimme des Wesens. */
export function useSpeakOptions(): SpeakOptions & { autoRead: boolean } {
  const { locale } = useI18n();
  const { objects } = useJarvState();
  const speech = useEffectiveSettings()?.speech;
  return {
    engine: speech?.engine ?? 'local',
    autoRead: speech?.autoRead ?? false,
    locale,
    voice: objectsOfKind(objects, 'creature')[0]?.data.voice,
  };
}

/** Ob und wie weit diese Nachricht gerade vorgelesen wird. */
export function useSpeaking(id: string): Speaking | null {
  const speaking = useSyncExternalStore(speaker.subscribe, speaker.speaking);
  return speaking?.id === id ? speaking : null;
}

/** Die Geschwindigkeit als Knopf, der durch die Stufen schaltet. */
function RateButton() {
  const { t } = useI18n();
  const rate = useSyncExternalStore(speaker.subscribe, speaker.rate);
  const next = SPEECH_RATES[(SPEECH_RATES.indexOf(rate) + 1) % SPEECH_RATES.length] ?? 1;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-7 rounded-full px-2 text-xs text-muted-foreground tabular-nums hover:text-foreground"
      aria-label={t('speech.read.rate', { rate: String(rate) })}
      onClick={() => {
        speaker.setRate(next);
      }}
    >
      {rate}×
    </Button>
  );
}

/**
 * Vorlesen an einer Antwort. Solange die Stimme erzeugt wird, dreht sich ein Kreis (ein Klick
 * bricht ab); beim Abspielen gibt es Pause und Weiter, die Geschwindigkeit und Stopp.
 */
export function ReadAloudButton({ id, text }: { id: string; text: string }) {
  const { t } = useI18n();
  const options = useSpeakOptions();
  const speaking = useSpeaking(id);
  const error = useSyncExternalStore(speaker.subscribe, speaker.error);
  const failed = error?.id === id ? error.message : null;
  const stop = () => {
    speaker.stop();
  };

  if (speaking?.phase === 'loading') {
    return (
      <IconButton
        icon={Loader2}
        size="icon-sm"
        label={t('speech.read.loading')}
        className="text-primary [&_svg]:animate-spin"
        onClick={stop}
      />
    );
  }
  if (speaking) {
    const paused = speaking.phase === 'paused';
    return (
      <span className="flex items-center gap-0.5 rounded-full bg-primary/10 text-primary">
        <IconButton
          icon={paused ? Play : Pause}
          size="icon-sm"
          label={t(paused ? 'speech.read.resume' : 'speech.read.pause')}
          className="text-primary"
          onClick={() => {
            if (paused) speaker.resume();
            else speaker.pause();
          }}
        />
        <RateButton />
        <IconButton
          icon={Square}
          size="icon-sm"
          label={t('speech.read.stop')}
          className="text-primary"
          onClick={stop}
        />
      </span>
    );
  }
  return (
    <>
      <IconButton
        icon={Volume2}
        size="icon-sm"
        label={t('speech.read')}
        onClick={() => {
          void speaker.speak(id, text, options);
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
  const { autoRead, engine, locale, voice } = useSpeakOptions();
  const streaming = useRef(new Set<string>());
  useEffect(() => {
    for (const message of messages) {
      if (message.data.role !== 'agent') continue;
      if (message.data.status === 'streaming') {
        streaming.current.add(message.id);
      } else if (streaming.current.delete(message.id)) {
        const visible = document.visibilityState === 'visible';
        if (autoRead && visible && message.data.status === 'done' && message.data.text) {
          void speaker.speak(message.id, message.data.text, { engine, locale, voice });
        }
      }
    }
  }, [messages, autoRead, engine, locale, voice]);
  useEffect(
    () => () => {
      speaker.stop();
    },
    [],
  );
}

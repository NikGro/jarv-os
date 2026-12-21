import { CREATURE_VOICES, type CreatureVoice, type ClientObject } from '@jarvos/schema';
import { Loader2, Square, Volume2 } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useSpeakOptions, useSpeaking } from '@/speech/ReadAloud';
import { speaker } from '@/speech/speaker';
import { useAction } from '@/useAction';

const PREVIEW_ID = 'voice-preview';

/** Die Stimme des Wesens, mit einer Hörprobe. */
export function VoiceSettings({ creature }: { creature: ClientObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const { engine, locale } = useSpeakOptions();
  const preview = useSpeaking(PREVIEW_ID);
  const { voice, name } = creature.data;
  const listen = (chosen: CreatureVoice) => {
    void speaker.speak(PREVIEW_ID, t('settings.voice.sample', { name }), {
      engine,
      locale,
      voice: chosen,
    });
  };
  const PreviewIcon = preview?.phase === 'loading' ? Loader2 : preview ? Square : Volume2;
  return (
    <Section title={t('settings.voice.title')} description={t('settings.voice.hint')}>
      <Segmented<CreatureVoice>
        label={t('settings.voice.title')}
        value={voice}
        options={CREATURE_VOICES.map((value) => ({
          value,
          label: t(`settings.voice.${value}`),
        }))}
        onChange={(value) => {
          void run({ type: 'object.update', id: creature.id, changes: { voice: value } });
          listen(value);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={() => {
            if (preview) speaker.stop();
            else listen(voice);
          }}
        >
          <PreviewIcon className={preview?.phase === 'loading' ? 'animate-spin' : undefined} />
          {t(preview ? 'speech.read.stop' : 'settings.voice.preview')}
        </Button>
        {engine === 'device' && (
          <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
            {t('settings.voice.device')}
          </p>
        )}
      </div>
      <ErrorNote error={error} />
    </Section>
  );
}

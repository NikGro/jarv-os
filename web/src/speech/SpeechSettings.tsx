import type { SpeechEngine } from '@jarvos/schema';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Segmented } from '@/components/segmented';
import { SettingRow } from '@/components/setting-row';
import { StatusDot } from '@/components/status-dot';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { useAdvancedMode, useSettings } from '@/settings';
import { useAction } from '@/useAction';
import { browserRecognition } from '@/speech/recognition';

function StatusLine({ label, state }: { label: string; state: 'online' | 'offline' | 'missing' }) {
  const { t } = useI18n();
  return (
    <li>
      <StatusDot tone={state === 'online' ? 'good' : state === 'offline' ? 'bad' : 'off'}>
        {label}: {t(`speech.status.${state}`)}
      </StatusDot>
    </li>
  );
}

/** Einstellungen für Diktat und Vorlesen. */
export function SpeechSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  // Wer zuhört und vorliest, wählt man nur im erweiterten Modus; sonst ist es Jarv-OS.
  const advanced = useAdvancedMode();
  const { run, error } = useAction();
  const status = useRemote('speech.status', {}, null);
  if (!settings) return null;
  const { engine, autoRead } = settings.data.speech;
  const update = (changes: Partial<typeof settings.data.speech>) =>
    void run({
      type: 'object.update',
      id: settings.id,
      changes: { speech: { ...settings.data.speech, ...changes } },
    });
  const device = {
    recognition: browserRecognition() ? ('online' as const) : ('missing' as const),
    synthesis: 'speechSynthesis' in window ? ('online' as const) : ('missing' as const),
  };
  const shown = engine === 'local' ? status.data : device;

  return (
    <>
      {advanced && (
        <Section title={t('settings.speech.engine')} description={t('settings.speech.hint')}>
          <Segmented<SpeechEngine>
            label={t('settings.speech.engine')}
            value={engine}
            options={[
              { value: 'local', label: t('settings.speech.engine.local') },
              { value: 'device', label: t('settings.speech.engine.device') },
            ]}
            onChange={(value) => {
              update({ engine: value });
            }}
          />
          <p className="text-sm text-muted-foreground">
            {t(`settings.speech.engine.${engine}.hint`)}
          </p>
          {shown && (
            <ul className="grid gap-1">
              <StatusLine label={t('settings.speech.recognition')} state={shown.recognition} />
              <StatusLine label={t('settings.speech.synthesis')} state={shown.synthesis} />
            </ul>
          )}
          {!window.isSecureContext && (
            <p className="text-sm text-muted-foreground">{t('speech.blocked.insecure')}</p>
          )}
        </Section>
      )}
      <Section>
        <SettingRow
          label={t('settings.speech.auto_read')}
          hint={t('settings.speech.auto_read_hint')}
        >
          <Switch
            checked={autoRead}
            aria-label={t('settings.speech.auto_read')}
            onCheckedChange={(on) => {
              update({ autoRead: on });
            }}
          />
        </SettingRow>
        <ErrorNote error={error} />
      </Section>
    </>
  );
}

import type { SpeechEngine } from '@jarvos/schema';
import { Card, ErrorNote, Segmented, Switch } from '../components.js';
import { useI18n } from '../i18n.js';
import { useRemote } from '../jarv.js';
import { useSettings } from '../settings.js';
import { useAction } from '../useAction.js';
import { browserRecognition } from './recognition.js';

function StatusLine({ label, state }: { label: string; state: 'online' | 'offline' | 'missing' }) {
  const { t } = useI18n();
  return (
    <li className={`speech-status ${state}`}>
      <span className="dot" aria-hidden="true" />
      {label}: {t(`speech.status.${state}`)}
    </li>
  );
}

/** Einstellungen für Diktat und Vorlesen. */
export function SpeechSettings() {
  const { t } = useI18n();
  const settings = useSettings();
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
    <Card>
      <h2>{t('settings.speech.title')}</h2>
      <p className="muted small">{t('settings.speech.hint')}</p>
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
      <p className="muted small">{t(`settings.speech.engine.${engine}.hint`)}</p>
      {shown && (
        <ul className="speech-statuses">
          <StatusLine label={t('settings.speech.recognition')} state={shown.recognition} />
          <StatusLine label={t('settings.speech.synthesis')} state={shown.synthesis} />
        </ul>
      )}
      {!window.isSecureContext && <p className="muted small">{t('speech.blocked.insecure')}</p>}
      <div className="quiet-head">
        <h3>{t('settings.speech.auto_read')}</h3>
        <Switch
          checked={autoRead}
          label={t('settings.speech.auto_read')}
          onChange={(on) => {
            update({ autoRead: on });
          }}
        />
      </div>
      <p className="muted small">{t('settings.speech.auto_read_hint')}</p>
      <ErrorNote error={error} />
    </Card>
  );
}

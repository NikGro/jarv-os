import { objectsOfKind } from '@jarvos/sdk';
import { useEffect, useMemo } from 'react';
import { Card, ErrorNote, Switch } from './components.js';
import { useI18n } from './i18n.js';
import { useJarvState } from './jarv.js';
import { useAction } from './useAction.js';

const DEFAULT_QUIET = { start: '22:00', end: '07:00' };

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function useSettings() {
  const { objects } = useJarvState();
  return objectsOfKind(objects, 'settings')[0];
}

/**
 * Übernimmt beim ersten Öffnen die Zeitzone des Browsers, damit Zeitpläne und Ruhezeiten
 * ohne Einrichtung zur Uhr des Nutzers passen.
 */
export function useAdoptTimeZone(): void {
  const settings = useSettings();
  const { run } = useAction();
  const missing = settings !== undefined && settings.data.timezone === null;
  const id = settings?.id;
  useEffect(() => {
    if (missing && id) {
      void run({ type: 'object.update', id, changes: { timezone: deviceTimeZone() } });
    }
  }, [missing, id, run]);
}

/** Karte in den Einstellungen: Zeitzone und Ruhezeiten. */
export function TimeSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  const zones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);
  if (!settings) return null;
  const { timezone, quietHours } = settings.data;
  const device = deviceTimeZone();
  const update = (changes: Record<string, unknown>) =>
    void run({ type: 'object.update', id: settings.id, changes });

  return (
    <Card>
      <h2>{t('settings.time.title')}</h2>
      <label className="field">
        <span>{t('settings.time.timezone')}</span>
        <select
          value={timezone ?? device}
          onChange={(e) => {
            update({ timezone: e.target.value });
          }}
        >
          {(zones.includes(timezone ?? device) ? zones : [timezone ?? device, ...zones]).map(
            (zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ),
          )}
        </select>
      </label>
      {timezone !== device && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            update({ timezone: device });
          }}
        >
          {t('settings.time.use_device', { zone: device.replaceAll('_', ' ') })}
        </button>
      )}
      <div className="quiet-hours">
        <div className="quiet-head">
          <h3>{t('settings.time.quiet')}</h3>
          <Switch
            checked={quietHours !== null}
            label={t('settings.time.quiet')}
            onChange={(on) => {
              update({ quietHours: on ? DEFAULT_QUIET : null });
            }}
          />
        </div>
        <p className="muted small">{t('settings.time.quiet_hint')}</p>
        {quietHours && (
          <div className="field-row">
            {(['start', 'end'] as const).map((edge) => (
              <label key={edge} className="field">
                <span>{t(edge === 'start' ? 'settings.time.from' : 'settings.time.to')}</span>
                <input
                  type="time"
                  value={quietHours[edge]}
                  required
                  onChange={(e) => {
                    if (e.target.value)
                      update({ quietHours: { ...quietHours, [edge]: e.target.value } });
                  }}
                />
              </label>
            ))}
          </div>
        )}
      </div>
      <ErrorNote error={error} />
    </Card>
  );
}

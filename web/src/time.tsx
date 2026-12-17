import { useEffect, useMemo } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Field } from '@/components/field';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { useSettings } from '@/settings';
import { useAction } from '@/useAction';

const DEFAULT_QUIET = { start: '22:00', end: '07:00' };

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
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

/** Bereich in den Einstellungen: Zeitzone und Ruhezeiten. */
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

  const current = timezone ?? device;
  return (
    <>
      <Section title={t('settings.time.timezone')}>
        <Select
          value={current}
          onValueChange={(zone) => {
            update({ timezone: zone });
          }}
        >
          <SelectTrigger aria-label={t('settings.time.timezone')} className="w-full sm:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(zones.includes(current) ? zones : [current, ...zones]).map((zone) => (
              <SelectItem key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {timezone !== device && (
          <Button
            variant="link"
            className="h-auto justify-self-start p-0"
            onClick={() => {
              update({ timezone: device });
            }}
          >
            {t('settings.time.use_device', { zone: device.replaceAll('_', ' ') })}
          </Button>
        )}
      </Section>
      <Section title={t('settings.time.quiet')}>
        <SettingRow label={t('settings.time.quiet')} hint={t('settings.time.quiet_hint')}>
          <Switch
            checked={quietHours !== null}
            aria-label={t('settings.time.quiet')}
            onCheckedChange={(on) => {
              update({ quietHours: on ? DEFAULT_QUIET : null });
            }}
          />
        </SettingRow>
        {quietHours && (
          <div className="flex flex-wrap gap-3">
            {(['start', 'end'] as const).map((edge) => (
              <Field
                key={edge}
                label={t(edge === 'start' ? 'settings.time.from' : 'settings.time.to')}
              >
                <Input
                  type="time"
                  className="w-auto"
                  value={quietHours[edge]}
                  required
                  onChange={(e) => {
                    if (e.target.value)
                      update({ quietHours: { ...quietHours, [edge]: e.target.value } });
                  }}
                />
              </Field>
            ))}
          </div>
        )}
        <ErrorNote error={error} />
      </Section>
    </>
  );
}

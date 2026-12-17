import { useEffect, useMemo } from 'react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useI18n } from '@/i18n';
import { useSettings } from '@/settings';
import { useAction } from '@/useAction';

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Übernimmt beim ersten Öffnen die Zeitzone des Browsers, damit Zeitpläne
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

/** Bereich in den Einstellungen: die Zeitzone. */
export function TimeSettings() {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  const zones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);
  if (!settings) return null;
  const { timezone } = settings.data;
  const device = deviceTimeZone();
  const update = (changes: Record<string, unknown>) =>
    void run({ type: 'object.update', id: settings.id, changes });

  const current = timezone ?? device;
  return (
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
      <ErrorNote error={error} />
    </Section>
  );
}

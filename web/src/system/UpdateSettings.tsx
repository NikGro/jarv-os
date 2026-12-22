import type { SystemRequest, SystemStatus } from '@jarvos/schema';
import { Download, LoaderCircle, RefreshCw } from 'lucide-react';
import { nativeApp, SIDESTORE_URL } from '@/app/native';
import { ErrorNote } from '@/components/error-note';
import { Meter } from '@/components/meter';
import { Section } from '@/components/section';
import { SettingRow } from '@/components/setting-row';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { formatDateTime } from '@/format';
import { useI18n } from '@/i18n';
import { Markdown } from '@/markdown';
import { useSettings } from '@/settings';
import { useAction } from '@/useAction';

/** Die Version der iPhone-App, wenn die Oberfläche darin läuft; aktualisiert wird sie in SideStore. */
function AppVersion() {
  const { t } = useI18n();
  const app = nativeApp();
  if (!app) return null;
  return (
    <Section>
      <SettingRow
        label={t('updates.app', { version: app.version })}
        hint={t(app.outdated ? 'updates.app.outdated' : 'updates.app.current')}
      >
        <Button asChild variant={app.outdated ? 'default' : 'secondary'}>
          <a href={SIDESTORE_URL}>{t('updates.app.open')}</a>
        </Button>
      </SettingRow>
    </Section>
  );
}

/** Version des Systems und anstehendes Update. */
function SystemVersion({ system }: { system: SystemStatus }) {
  const { t, locale } = useI18n();
  const { attempt, client, error } = useAction();
  const { version, available, notes, state, ready, progress, remainingSeconds, checkedAt } = system;
  const busy = state !== 'idle' && state !== 'loading' && state !== 'failed';
  const request = (kind: SystemRequest) =>
    void attempt(() => client.request('system.update', { request: kind }));
  return (
    <>
      <Section>
        <SettingRow
          label={t('updates.version', { version })}
          hint={
            available
              ? undefined
              : checkedAt
                ? t('updates.current', { time: formatDateTime(checkedAt, locale) })
                : t('updates.unchecked')
          }
        >
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              request('check');
            }}
          >
            <RefreshCw
              className={state === 'checking' ? 'motion-safe:animate-spin' : undefined}
              aria-hidden="true"
            />
            {t('updates.check')}
          </Button>
        </SettingRow>
      </Section>
      {available && (
        <Section title={t('updates.available', { version: available })}>
          {notes && <Markdown text={notes} />}
          {(state === 'loading' || state === 'installing') && (
            <Meter
              label={t(`updates.${state}`)}
              value={(progress ?? 0) * 100}
              hint={
                remainingSeconds === null
                  ? null
                  : remainingSeconds < 60
                    ? t('updates.remaining.short')
                    : t('updates.remaining', { minutes: Math.round(remainingSeconds / 60) })
              }
            />
          )}
          {state === 'restarting' && (
            <p role="status" className="flex items-center gap-2 text-sm">
              <LoaderCircle
                className="size-4 text-primary motion-safe:animate-spin"
                aria-hidden="true"
              />
              {t('updates.restarting')}
            </p>
          )}
          {ready && !busy && <p className="text-sm">{t('updates.ready')}</p>}
          {state !== 'installing' && state !== 'restarting' && (
            <Button
              type="button"
              className="justify-self-start"
              disabled={busy}
              onClick={() => {
                request('install');
              }}
            >
              <Download aria-hidden="true" />
              {t('updates.install')}
            </Button>
          )}
          <p className="text-sm text-muted-foreground">{t('updates.hint')}</p>
        </Section>
      )}
      <ErrorNote error={state === 'failed' ? t('updates.failed') : error} />
      <Preload
        onEnabled={() => {
          request('load');
        }}
      />
    </>
  );
}

/** Schalter im erweiterten Modus: neue Versionen im Voraus laden. */
function Preload({ onEnabled }: { onEnabled: () => void }) {
  const { t } = useI18n();
  const settings = useSettings();
  const { run, error } = useAction();
  if (!settings?.data.advanced) return null;
  return (
    <Section>
      <SettingRow label={t('updates.preload')} hint={t('updates.preload.hint')}>
        <Switch
          checked={settings.data.preloadUpdates}
          aria-label={t('updates.preload')}
          onCheckedChange={(preloadUpdates) => {
            void run({ type: 'object.update', id: settings.id, changes: { preloadUpdates } });
            if (preloadUpdates) onEnabled();
          }}
        />
      </SettingRow>
      <ErrorNote error={error} />
    </Section>
  );
}

/** Bereich in den Einstellungen: ein Update für das ganze System, dazu die App. */
export function UpdateSettings({ system }: { system: SystemStatus | null }) {
  return (
    <>
      {system && <SystemVersion system={system} />}
      <AppVersion />
    </>
  );
}

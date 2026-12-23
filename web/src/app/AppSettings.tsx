import { InstallButton, PairButtons, usePairing } from '@/app/AppLinks';
import { iphoneBrowser } from '@/app/native';
import { ErrorNote } from '@/components/error-note';
import { QrCode } from '@/components/qr-code';
import { Section } from '@/components/section';
import { StatusDot } from '@/components/status-dot';
import { useI18n } from '@/i18n';

const tones = { online: 'good', connecting: 'pending', offline: 'bad', off: 'off' } as const;

/** Bereich in den Einstellungen: die iPhone-App installieren und mit diesem Gerät koppeln. */
export function AppSettings() {
  const { t } = useI18n();
  const { data, error } = usePairing();
  // Mit demselben iPhone lässt sich der Code nicht scannen.
  const phone = iphoneBrowser();
  return (
    <>
      <Section title={t('app.install.title')}>
        <p className="text-sm text-muted-foreground">{t('app.install.hint')}</p>
        <InstallButton />
      </Section>
      <Section title={t('app.pair.title')}>
        {data?.link ? (
          <div className="flex flex-wrap items-center gap-5">
            {!phone && <QrCode text={data.link} label={t('app.pair.qr')} />}
            <div className="grid min-w-0 flex-1 basis-56 gap-3">
              <p className="text-sm text-muted-foreground">
                {t(phone ? 'app.pair.phone' : 'app.pair.hint')}
              </p>
              <PairButtons link={data.link} />
            </div>
          </div>
        ) : (
          data && <p className="text-sm text-muted-foreground">{t('app.pair.loopback')}</p>
        )}
        {data && <StatusDot tone={tones[data.state]}>{t(`app.remote.${data.state}`)}</StatusDot>}
        <ErrorNote error={error} />
      </Section>
    </>
  );
}

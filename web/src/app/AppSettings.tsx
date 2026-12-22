import { Copy, Download, Smartphone } from 'lucide-react';
import { SIDESTORE_URL } from '@/app/native';
import { ErrorNote } from '@/components/error-note';
import { QrCode } from '@/components/qr-code';
import { Section } from '@/components/section';
import { StatusDot } from '@/components/status-dot';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { copyText } from '@/lib/clipboard';
import { hostScope } from '@/lib/host-scope';

const tones = { online: 'good', connecting: 'pending', offline: 'bad', off: 'off' } as const;

/** Bereich in den Einstellungen: die iPhone-App installieren und mit diesem Gerät koppeln. */
export function AppSettings() {
  const { t } = useI18n();
  // Über localhost erreicht ein Handy das Gerät nicht.
  const local = hostScope(location.hostname) === 'loopback' ? null : location.origin;
  const { data, error } = useRemote('remote.status', { local }, 'remote');
  return (
    <>
      <Section title={t('app.install.title')}>
        <p className="text-sm text-muted-foreground">{t('app.install.hint')}</p>
        <Button asChild variant="secondary" className="justify-self-start">
          <a href={SIDESTORE_URL}>
            <Download aria-hidden="true" />
            {t('app.install.action')}
          </a>
        </Button>
      </Section>
      <Section title={t('app.pair.title')}>
        {data?.link ? (
          <div className="flex flex-wrap items-center gap-5">
            <QrCode text={data.link} label={t('app.pair.qr')} />
            <div className="grid min-w-0 flex-1 basis-56 gap-3">
              <p className="text-sm text-muted-foreground">{t('app.pair.hint')}</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="secondary">
                  <a href={data.link}>
                    <Smartphone aria-hidden="true" />
                    {t('app.pair.open')}
                  </a>
                </Button>
                <Button variant="ghost" onClick={() => void copyText(data.link ?? '')}>
                  <Copy aria-hidden="true" />
                  {t('app.pair.copy')}
                </Button>
              </div>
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

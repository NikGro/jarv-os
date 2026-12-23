import { Copy, Download, Smartphone } from 'lucide-react';
import { SIDESTORE_URL } from '@/app/native';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useRemote } from '@/jarv';
import { copyText } from '@/lib/clipboard';
import { hostScope } from '@/lib/host-scope';

/** Zustand der Verbindung für die App und der Link zum Koppeln. */
export function usePairing() {
  // Über localhost erreicht ein Handy das Gerät nicht.
  const local = hostScope(location.hostname) === 'loopback' ? null : location.origin;
  return useRemote('remote.status', { local }, 'remote');
}

export function InstallButton() {
  const { t } = useI18n();
  return (
    <Button asChild variant="secondary" className="justify-self-start">
      <a href={SIDESTORE_URL}>
        <Download aria-hidden="true" />
        {t('app.install.action')}
      </a>
    </Button>
  );
}

/** Der Link zum Koppeln, zum Öffnen in der App oder zum Kopieren. */
export function PairButtons({ link }: { link: string }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="secondary">
        <a href={link}>
          <Smartphone aria-hidden="true" />
          {t('app.pair.open')}
        </a>
      </Button>
      <Button variant="outline" onClick={() => void copyText(link)}>
        <Copy aria-hidden="true" />
        {t('app.pair.copy')}
      </Button>
    </div>
  );
}

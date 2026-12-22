import { Download, Share, X } from 'lucide-react';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { dismissInstall, install, useInstallOffer } from './install';

/**
 * Bietet an, Jarv-OS wie eine App auf den Home-Bildschirm zu legen: auf Android mit dem
 * Dialog des Browsers, auf dem iPhone mit dem Weg über „Teilen“.
 */
export function InstallHint() {
  const { t } = useI18n();
  const offer = useInstallOffer();
  if (!offer) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-2.5 rounded-2xl border bg-card/70 py-0.5 pr-1 pl-4 text-xs md:text-sm"
    >
      {offer === 'prompt' ? (
        <Download className="size-4 shrink-0 text-primary" aria-hidden="true" />
      ) : (
        <Share className="size-4 shrink-0 text-primary" aria-hidden="true" />
      )}
      <p className="min-w-0 flex-1">{t(offer === 'prompt' ? 'install.prompt' : 'install.ios')}</p>
      {offer === 'prompt' && (
        <Button size="sm" onClick={() => void install()}>
          {t('install.action')}
        </Button>
      )}
      <IconButton icon={X} label={t('install.dismiss')} size="icon-sm" onClick={dismissInstall} />
    </div>
  );
}

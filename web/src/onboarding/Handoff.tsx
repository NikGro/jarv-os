import { ArrowRight } from 'lucide-react';
import { QrCode } from '@/components/qr-code';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';

/** Ob sich die Einrichtung ans Handy übergeben lässt: am Rechner, unter einer Adresse im Netz. */
export function canHandOff(): boolean {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  return !local && window.matchMedia('(min-width: 48rem) and (pointer: fine)').matches;
}

/** Ganz am Anfang am Rechner: per QR-Code auf dem Handy weitermachen oder hier bleiben. */
export function Handoff({ onStay }: { onStay: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <div className="grid gap-1 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{t('onboarding.handoff.title')}</h1>
        <p className="text-muted-foreground">{t('onboarding.handoff.text')}</p>
      </div>
      <QrCode text={window.location.origin} label={t('onboarding.handoff.title')} />
      <p className="text-sm text-muted-foreground wrap-anywhere">{window.location.origin}</p>
      <Button type="button" size="lg" variant="secondary" className="w-full" onClick={onStay}>
        {t('onboarding.handoff.stay')}
        <ArrowRight />
      </Button>
    </>
  );
}

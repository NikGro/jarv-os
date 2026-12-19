import { DEVICE_SCREEN_PATH, inviteLink, type DeviceScreen as Screen } from '@jarvos/schema';
import { useEffect, useState } from 'react';
import { QrCode } from '@/components/qr-code';
import { Creature } from '@/creature/Creature';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';

/** Pfad der Web-GUI, den der Browser am Gerät öffnet: `#/geraet`. */
const DEVICE_ROUTE = 'geraet';
/** So oft holt der Bildschirm Adressen und Einladung neu. */
const REFRESH_MS = 60 * 1000;

export function isDeviceScreen(hash: string): boolean {
  return hash.replace(/^#\/?/, '') === DEVICE_ROUTE;
}

type State = { screen: Screen } | { error: 'remote' | 'offline' } | null;

function useDeviceScreen(): State {
  const [state, setState] = useState<State>(null);
  useEffect(() => {
    const load = () => {
      fetch(DEVICE_SCREEN_PATH, { cache: 'no-store' })
        .then(async (response) => {
          if (response.status === 403) setState({ error: 'remote' });
          else if (!response.ok) setState({ error: 'offline' });
          else setState({ screen: (await response.json()) as Screen });
        })
        .catch(() => {
          setState({ error: 'offline' });
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state;
}

function Code({ text, title, hint }: { text: string; title: string; hint: string }) {
  return (
    <figure className="grid w-72 justify-items-center gap-3 text-center">
      <QrCode text={text} label={title} className="size-64" />
      <figcaption className="grid gap-1">
        <strong className="text-lg font-medium">{title}</strong>
        <span className="text-sm text-muted-foreground">{hint}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Der ruhige Startbildschirm für einen Bildschirm am Gerät: QR-Code mit einer Adresse, unter
 * der sich Jarv-OS selbst erreicht hat, und nach der Einrichtung ein zweiter mit einer
 * Einladung für ein Administratorkonto, falls man sich ausgesperrt hat.
 */
export function DeviceScreen() {
  const { t, locale } = useI18n();
  const state = useDeviceScreen();
  const screen = state && 'screen' in state ? state.screen : null;
  const address = screen?.addresses[0];
  return (
    <main className="grid min-h-dvh place-items-center p-8">
      <div className="grid justify-items-center gap-8">
        <Creature size={140} mood={state && 'error' in state ? 'worried' : 'awake'} />
        <div className="grid gap-1 text-center">
          <h1 className="text-3xl font-semibold tracking-tight">{t('device.title')}</h1>
          {address && <p className="text-lg text-muted-foreground">{address}</p>}
        </div>
        {state && 'error' in state && (
          <p className="max-w-md text-center text-muted-foreground">
            {t(`device.error.${state.error}`)}
          </p>
        )}
        {screen && !address && (
          <p className="max-w-md text-center text-muted-foreground">{t('device.no_address')}</p>
        )}
        {screen && address && (
          <div className="flex flex-wrap justify-center gap-10">
            <Code
              text={address}
              title={screen.configured ? t('device.open') : t('device.setup')}
              hint={t('device.scan')}
            />
            {screen.invite && (
              <Code
                text={inviteLink(address, screen.invite.code)}
                title={t('device.invite')}
                hint={t('device.invite_hint', {
                  time: formatTime(screen.invite.expiresAt, locale),
                })}
              />
            )}
          </div>
        )}
      </div>
    </main>
  );
}

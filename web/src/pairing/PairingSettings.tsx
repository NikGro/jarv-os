import type { PairingInvite } from '@jarvos/schema';
import { useEffect, useMemo, useState } from 'react';
import { Copy, QrCode as QrIcon } from 'lucide-react';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { StatusDot } from '@/components/status-dot';
import { Button } from '@/components/ui/button';
import { copyText } from '@/lib/clipboard';
import { formatTime } from '@/format';
import { useI18n } from '@/i18n';
import { useClient, useRemote } from '@/jarv';
import { isLoopback, qrPath } from '@/pairing/qr';

function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => qrPath(text), [text]);
  return (
    <svg
      className="size-48 shrink-0 rounded-xl border bg-white p-2"
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      role="img"
    >
      <title>{label}</title>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** Koppelt die App mit diesem Gerät: QR-Code mit Schlüssel, Einmal-Code und Adressen. */
export function PairingSettings() {
  const { t, locale } = useI18n();
  const jarv = useClient();
  const status = useRemote('remote.status', {}, 'remote');
  const [invite, setInvite] = useState<PairingInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const local = isLoopback(location.hostname) ? null : location.origin;

  // Abgelaufene Codes verschwinden von selbst.
  useEffect(() => {
    if (!invite) return;
    const timer = setTimeout(
      () => {
        setInvite(null);
      },
      new Date(invite.expiresAt).getTime() - Date.now(),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [invite]);

  const create = () => {
    setError(null);
    jarv
      .request('remote.invite', { local })
      .then(setInvite)
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      });
  };

  const state = status.data?.state;
  const relay = status.data?.relay ?? null;

  return (
    <Section title={t('settings.pairing.title')} description={t('settings.pairing.hint')}>
      {state && (
        <StatusDot
          tone={
            state === 'online'
              ? 'good'
              : state === 'connecting'
                ? 'pending'
                : state === 'offline'
                  ? 'bad'
                  : 'off'
          }
        >
          {t(`settings.pairing.state.${state}`, { relay: relay ?? '' })}
        </StatusDot>
      )}
      {!local && <p className="text-sm text-muted-foreground">{t('settings.pairing.loopback')}</p>}
      {invite ? (
        <div className="flex flex-wrap items-center gap-5">
          <QrCode text={invite.link} label={t('settings.pairing.qr')} />
          <div className="grid min-w-0 flex-1 basis-56 gap-2">
            <p>{t('settings.pairing.scan')}</p>
            <p className="text-sm text-muted-foreground">
              {t('settings.pairing.expires', { time: formatTime(invite.expiresAt, locale) })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void copyText(invite.link)}>
                <Copy />
                {t('settings.pairing.copy')}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setInvite(null);
                }}
              >
                {t('settings.pairing.done')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <Button className="justify-self-start" onClick={create}>
          <QrIcon />
          {t('settings.pairing.create')}
        </Button>
      )}
      <ErrorNote error={error ?? status.error} />
    </Section>
  );
}

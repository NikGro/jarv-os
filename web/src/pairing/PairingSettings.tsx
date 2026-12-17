import type { PairingInvite } from '@jarvos/schema';
import { useEffect, useMemo, useState } from 'react';
import { Card, CopyButton, ErrorNote } from '../components.js';
import { formatTime } from '../format.js';
import { useI18n } from '../i18n.js';
import { useClient, useRemote } from '../jarv.js';
import { isLoopback, qrPath } from './qr.js';

function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => qrPath(text), [text]);
  return (
    <svg className="qr-code" viewBox={`0 0 ${String(size)} ${String(size)}`} role="img">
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
    <Card>
      <h2>{t('settings.pairing.title')}</h2>
      <p className="muted small">{t('settings.pairing.hint')}</p>
      {state && (
        <p className={`status-line small ${state}`}>
          <span className="dot" aria-hidden="true" />
          {t(`settings.pairing.state.${state}`, { relay: relay ?? '' })}
        </p>
      )}
      {!local && <p className="muted small">{t('settings.pairing.loopback')}</p>}
      {invite ? (
        <div className="pairing">
          <QrCode text={invite.link} label={t('settings.pairing.qr')} />
          <div>
            <p>{t('settings.pairing.scan')}</p>
            <p className="muted small">
              {t('settings.pairing.expires', { time: formatTime(invite.expiresAt, locale) })}
            </p>
            <div className="row">
              <CopyButton text={invite.link} label={t('settings.pairing.copy')} />
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setInvite(null);
                }}
              >
                {t('settings.pairing.done')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button type="button" className="button primary" onClick={create}>
          {t('settings.pairing.create')}
        </button>
      )}
      <ErrorNote error={error ?? status.error} />
    </Card>
  );
}

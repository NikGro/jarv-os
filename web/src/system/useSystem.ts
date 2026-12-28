import { useEffect, useRef } from 'react';
import { isNewer } from '@/app/version';
import { useRemote } from '@/jarv';

/**
 * Der Zustand des Betriebssystems; `null`, wenn Jarv-OS nur als Container läuft. Läuft nach einem
 * Update eine neue Version, lädt die Seite neu, damit Oberfläche und Core zusammenpassen.
 */
export function useSystem() {
  const { data } = useRemote('system.status', {}, 'system');
  const started = useRef<string>(undefined);
  const version = data?.version;
  useEffect(() => {
    if (version === undefined) return;
    started.current ??= version;
    if (started.current !== version) location.reload();
  }, [version]);
  if (data?.available && !isNewer(data.version, data.available))
    return { ...data, available: null, ready: false };
  return data ?? null;
}

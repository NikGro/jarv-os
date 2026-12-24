import { useSingle } from '@/jarv';

/** Die Einstellungen von Jarv-OS (ein Objekt, synchron auf allen Geräten). */
export function useSettings() {
  return useSingle('settings');
}

/** Der erweiterte Modus schaltet die technischen Bedienelemente frei. */
export function useAdvancedMode(): boolean {
  return useSettings()?.data.advanced ?? false;
}

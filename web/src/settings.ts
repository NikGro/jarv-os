import { objectsOfKind } from '@jarvos/sdk';
import { useJarvState } from '@/jarv';

/** Die Einstellungen von Jarv-OS (ein Objekt, synchron auf allen Geräten). */
export function useSettings() {
  const { objects } = useJarvState();
  return objectsOfKind(objects, 'settings')[0];
}

/** Der erweiterte Modus schaltet die technischen Bedienelemente frei. */
export function useAdvancedMode(): boolean {
  return useSettings()?.data.advanced ?? false;
}

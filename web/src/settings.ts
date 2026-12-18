import { effectiveSettings } from '@jarvos/schema';
import { objectsOfKind } from '@jarvos/sdk';
import { useJarvState } from '@/jarv';

/** Die Einstellungen von Jarv-OS (ein Objekt, synchron auf allen Geräten). */
export function useSettings() {
  const { objects } = useJarvState();
  return objectsOfKind(objects, 'settings')[0];
}

/** Die Einstellungen, die gerade gelten; im empfohlenen Modus mit festen Empfehlungen. */
export function useEffectiveSettings() {
  const settings = useSettings();
  return settings && effectiveSettings(settings.data);
}

/**
 * Der erweiterte Modus. Ohne ihn schaut man im Arbeitsplatz zu, was der Agent tut, und
 * technische Einstellungen bleiben bei der Empfehlung.
 */
export function useAdvancedMode(): boolean {
  return useSettings()?.data.advanced ?? false;
}

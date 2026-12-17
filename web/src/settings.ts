import { objectsOfKind } from '@jarvos/sdk';
import { useJarvState } from './jarv.js';

/** Die Einstellungen von Jarv-OS (ein Objekt, synchron auf allen Geräten). */
export function useSettings() {
  const { objects } = useJarvState();
  return objectsOfKind(objects, 'settings')[0];
}

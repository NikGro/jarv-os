import { effectiveSettings, SettingsData, type JarvObject } from '@jarvos/schema';
import type { Store } from './store.js';

export type Settings = JarvObject<'settings'>;

/** Legt beim ersten Start die Einstellungen an. */
export function ensureSettings(store: Store): void {
  if (!findSettings(store)) {
    store.dispatch({ type: 'object.create', kind: 'settings', data: {} }, 'system');
  }
}

/** Das eine Einstellungs-Objekt; vor `ensureSettings` gibt es noch keins. */
export function findSettings(store: Store): Settings | undefined {
  return Object.values(store.objects).find((o): o is Settings => o.kind === 'settings');
}

/** Die Einstellungen, die gerade gelten (mit den Empfehlungen des empfohlenen Modus). */
export function currentSettings(store: Store): SettingsData {
  return effectiveSettings(findSettings(store)?.data ?? SettingsData.parse({}));
}

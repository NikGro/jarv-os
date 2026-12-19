import { DEFAULT_MODELS } from '@jarvos/schema';
import { describe, expect, it } from 'vitest';
import { currentSettings, ensureSettings, findSettings } from './settings.js';
import { Store } from './store.js';

describe('currentSettings', () => {
  it('nimmt ohne Einstellungs-Objekt die Standardwerte', () => {
    expect(currentSettings(new Store(':memory:')).models).toEqual(DEFAULT_MODELS);
  });

  it('wendet die gewählten Modelle nur im erweiterten Modus an', () => {
    const store = new Store(':memory:');
    ensureSettings(store);
    const id = findSettings(store)?.id ?? '';
    const models = { ...DEFAULT_MODELS, main: 'claude-sonnet-5-5' } as const;
    store.dispatch({ type: 'object.update', id, changes: { models } }, 'user');
    expect(currentSettings(store).models).toEqual(DEFAULT_MODELS);
    store.dispatch({ type: 'object.update', id, changes: { advanced: true } }, 'user');
    expect(currentSettings(store).models).toEqual(models);
  });
});

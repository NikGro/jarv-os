import { describe, expect, it } from 'vitest';
import { endpointFor, isNewer, syncUrlFor } from './routes';

describe('Wege der App', () => {
  it('leitet aus der Adresse im Heimnetz den Sync ab', () => {
    expect(syncUrlFor('http://jarv-os.local:8040')).toBe('ws://jarv-os.local:8040/sync');
    expect(syncUrlFor('https://jarv.example.org/')).toBe('wss://jarv.example.org/sync');
    expect(endpointFor('http://192.168.1.2:8040/', '/auth/pair')).toBe(
      'http://192.168.1.2:8040/auth/pair',
    );
  });

  it('meldet nur Benachrichtigungen nach der zuletzt gemeldeten', () => {
    expect(isNewer('2026-12-17T10:00:00.000Z', '')).toBe(true);
    expect(isNewer('2026-12-17T10:00:00.000Z', '2026-12-17T10:00:00.000Z')).toBe(false);
    expect(isNewer('2026-12-17T10:00:01.000Z', '2026-12-17T10:00:00.000Z')).toBe(true);
  });
});

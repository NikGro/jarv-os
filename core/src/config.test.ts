import { expect, test } from 'vitest';
import { loadConfig } from './config.js';

test('öffentliches Relay nur über TLS, ohne eingebettete Zugangsdaten', () => {
  const relay = (value: string) => loadConfig({ JARVOS_RELAY_URL: value }).relayUrl;
  expect(relay('https://relay.example/')).toBe('https://relay.example');
  expect(relay('http://127.0.0.1:8941')).toBe('http://127.0.0.1:8941');
  for (const url of [
    'http://relay.example',
    'https://user:pass@relay.example',
    'http://localhost.example',
    'broken',
  ])
    expect(relay(url)).toBeUndefined();
});

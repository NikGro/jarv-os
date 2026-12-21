import { it, expect } from 'vitest';
import { webhookScope } from './webhook-scope';
it.each([
  ['localhost', 'loopback'],
  ['127.0.0.1', 'loopback'],
  ['[::1]', 'loopback'],
  ['192.168.3.2', 'local'],
  ['172.31.0.1', 'local'],
  ['[fd00::1234]', 'local'],
  ['NG-Lab.local', 'local'],
  ['172.32.0.1', 'unknown'],
  ['127.example.org', 'unknown'],
  ['jarv.example.org', 'unknown'],
])('grenzt die Webhook-Adresse %s ein', (hostname, scope) => {
  expect(webhookScope(hostname)).toBe(scope);
});

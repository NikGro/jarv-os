import { describe, expect, it } from 'vitest';
import { restoreKey } from './ssh-tools.js';

describe('Schlüssel aus dem Tresor', () => {
  const key = [
    '-----BEGIN OPENSSH PRIVATE KEY-----',
    'a'.repeat(70),
    'b'.repeat(20),
    '-----END OPENSSH PRIVATE KEY-----',
    '',
  ].join('\n');

  it('bekommt seine Zeilen zurück, wenn sie beim Einfügen verloren gingen', () => {
    expect(restoreKey(key.replaceAll('\n', ' '))).toBe(key);
    expect(restoreKey(key.replaceAll('\n', ''))).toBe(key);
    expect(restoreKey(key)).toBe(key);
  });

  it('lässt Passwörter, wie sie sind', () => {
    expect(restoreKey(' ge heim ')).toBe(' ge heim ');
  });
});

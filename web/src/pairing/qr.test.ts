import { describe, expect, it } from 'vitest';
import { isLoopback, qrPath } from '@/pairing/qr';

describe('Koppeln', () => {
  it('zeichnet den QR-Code als Pfad mit Ruhezone', () => {
    const { size, path } = qrPath('jarvos://pair?k=abc&c=def&l=http://jarv-os.local:8040');
    expect(size).toBeGreaterThanOrEqual(25);
    expect(path).toMatch(/^M\d+ \d+h1v1h-1z/);
  });

  it('erkennt Adressen, die ein Handy nicht erreicht', () => {
    expect(isLoopback('localhost')).toBe(true);
    expect(isLoopback('127.0.0.1')).toBe(true);
    expect(isLoopback('jarv-os.local')).toBe(false);
    expect(isLoopback('192.168.1.20')).toBe(false);
  });
});

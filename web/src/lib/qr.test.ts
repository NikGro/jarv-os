import { describe, expect, it } from 'vitest';
import { qrPath } from '@/lib/qr';

describe('QR-Code', () => {
  it('zeichnet den QR-Code als Pfad mit Ruhezone', () => {
    const { size, path } = qrPath('http://jarv-os.local:8040/#/einladung/abc');
    expect(size).toBeGreaterThanOrEqual(25);
    expect(path).toMatch(/^M\d+ \d+h1v1h-1z/);
  });
});

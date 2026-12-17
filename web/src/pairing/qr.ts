import qrcode from 'qrcode-generator';

/** Ein QR-Code als SVG-Pfad: ein Quadrat pro dunklem Modul, mit Ruhezone. */
export function qrPath(text: string, margin = 2): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${String(col + margin)} ${String(row + margin)}h1v1h-1z`;
    }
  }
  return { size: count + 2 * margin, path };
}

/** Adressen, unter denen ein Handy dieses Gerät nicht erreicht. */
export function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.');
}

import { CanvasTexture, RepeatWrapping } from 'three';

// Kleine Bilder für Begleitzeichen, zur Laufzeit auf eine Leinwand gezeichnet.

/** Gezeichnet wird immer auf 128 × 128; `pixels` bestimmt, wie fein das Bild wird. */
function spriteTexture(
  draw: (ctx: OffscreenCanvasRenderingContext2D, size: number) => void,
  pixels = 128,
): CanvasTexture<OffscreenCanvas> {
  const canvas = new OffscreenCanvas(pixels, pixels);
  const ctx = canvas.getContext('2d');
  ctx?.scale(pixels / 128, pixels / 128);
  if (ctx) draw(ctx, 128);
  return new CanvasTexture(canvas);
}

export function letterTexture(letter: string) {
  return spriteTexture((ctx, size) => {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${String(size * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, size / 2, size / 2);
  });
}

/** Rahmen und Glas des Bildschirms, der vor den Augen schwebt. */
export function screenTexture() {
  return spriteTexture((ctx) => {
    ctx.fillStyle = 'rgba(1, 1, 2, 0.5)';
    ctx.strokeStyle = 'rgba(110, 150, 165, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    // Oben und unten gewölbt wie ein Curved-Monitor; die Fläche wird doppelt so breit gezeigt.
    ctx.lineJoin = 'round';
    ctx.moveTo(6, 10);
    ctx.quadraticCurveTo(64, 34, 122, 10);
    ctx.lineTo(118, 102);
    ctx.quadraticCurveTo(64, 124, 10, 102);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }, 256);
}

/** Das Licht des Bildschirms auf dem Gesicht: an seiner Oberkante am hellsten. */
export function glowTexture() {
  return spriteTexture((ctx, size) => {
    ctx.translate(size / 2, size);
    ctx.scale(0.5, 1);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
    glow.addColorStop(0, 'rgba(190, 236, 255, 0.4)');
    glow.addColorStop(0.45, 'rgba(170, 226, 255, 0.13)');
    glow.addColorStop(1, 'rgba(160, 220, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-size, -size, 2 * size, size);
  });
}

/** Codezeilen, die sich nahtlos wiederholen, damit sie durchlaufen können. */
export function codeTexture() {
  const texture = spriteTexture((ctx, size) => {
    const lines = [
      [0, 30, 22],
      [10, 44, 18],
      [10, 20, 40],
      [20, 52, 0],
      [20, 26, 30],
      [10, 16, 0],
      [0, 40, 26],
      [10, 58, 12],
      [0, 14, 0],
    ] as const;
    const step = size / lines.length;
    ctx.scale(1.25, 1);
    lines.forEach(([indent, first, second], i) => {
      const y = (i + 0.5) * step - 2;
      ctx.fillStyle = '#b7f4ff';
      ctx.fillRect(8 + indent, y, first, 4);
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(14 + indent + first, y, second, 4);
    });
  }, 256);
  texture.wrapT = RepeatWrapping;
  return texture;
}

export function starTexture() {
  return spriteTexture((ctx, size) => {
    const c = size / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? c * 0.95 : c * 0.22;
      const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(c + Math.cos(angle) * r, c + Math.sin(angle) * r);
    }
    ctx.fill();
  });
}

export function bulbTexture() {
  return spriteTexture((ctx, size) => {
    const c = size / 2;
    const glow = ctx.createRadialGradient(c, c * 0.85, 0, c, c * 0.85, c);
    glow.addColorStop(0, 'rgba(255,214,90,0.75)');
    glow.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    // Glaskolben
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(c, c * 0.78, c * 0.44, Math.PI * 0.78, Math.PI * 2.22);
    ctx.lineTo(c + c * 0.17, c * 1.4);
    ctx.lineTo(c - c * 0.17, c * 1.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6cf';
    ctx.beginPath();
    ctx.arc(c - c * 0.16, c * 0.64, c * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // Fassung
    ctx.fillStyle = '#8a7f73';
    ctx.fillRect(c - c * 0.19, c * 1.44, c * 0.38, c * 0.12);
    ctx.fillRect(c - c * 0.14, c * 1.6, c * 0.28, c * 0.1);
  });
}

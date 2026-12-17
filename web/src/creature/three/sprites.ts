import { CanvasTexture } from 'three';

// Kleine Bilder für Begleitzeichen und Schatten, zur Laufzeit auf eine Leinwand gezeichnet.

function spriteTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, 128);
  return new CanvasTexture(canvas);
}

export function shadowTexture() {
  return spriteTexture((ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    // Weiß, damit die Farbe des Materials den Ton bestimmt (dunkel bei Tag, hell bei Nacht)
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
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

import { useEffect, useRef, type RefObject } from 'react';

/** Lokale Pegelanzeige. Das Zeichnen löst keine React-Updates im Chat aus. */
export function Waveform({ level, label }: { level: RefObject<number>; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const history = new Float32Array(160);
    let width = 0;
    const resize = () => {
      width = canvas.clientWidth;
      const scale = Math.min(devicePixelRatio, 3);
      canvas.width = Math.round(width * scale);
      canvas.height = 40 * scale;
      ctx.scale(scale, scale);
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = getComputedStyle(canvas).color;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    let last = 0;
    let frame = 0;
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      if (!ctx || !canvas || now - last < (reduced.matches ? 150 : 40)) return;
      last = now;
      const peak = level.current;
      level.current = peak * 0.55;
      history.copyWithin(1, 0, history.length - 1);
      history[0] = peak;
      ctx.clearRect(0, 0, width, 40);
      for (let i = 0, x = width - 3; x > 1; i++, x -= 5) {
        const value = reduced.matches ? peak : (history[i] ?? 0);
        const h = Math.min(14, Math.sqrt(value) * 14);
        ctx.globalAlpha = 0.36 + Math.min(0.64, h / 9);
        ctx.beginPath();
        ctx.moveTo(x, 20 - h);
        ctx.lineTo(x, 20 + h + 0.1);
        ctx.stroke();
      }
    }
    frame = requestAnimationFrame(draw);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [level]);
  return (
    <canvas
      ref={ref}
      className="h-10 min-w-0 flex-1 text-foreground"
      role="img"
      aria-label={label}
    />
  );
}

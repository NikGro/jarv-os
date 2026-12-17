import { useEffect, useRef } from 'react';
import { Creature } from '@/creature/Creature';
import type { Mood } from '@/creature/mood';

/** Wie weit es sich höchstens zur Seite neigt (Grad). */
const MAX_TILT = 6;
/** Wie schnell die Neigung nachzieht, je Bild. */
const EASE = 0.1;

/**
 * Das Wesen im Onboarding: Es bleibt an seinem Platz, dreht Kopf und Blick zum Zeiger
 * (das macht das 3D-Wesen selbst) und neigt sich leicht in seine Richtung. Bei reduzierter
 * Bewegung steht es still.
 */
export function FollowingCreature({
  size,
  mood = 'awake',
  label,
}: {
  size: number;
  mood?: Mood;
  label?: string;
}) {
  const area = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let target = 0;
    let tilt = 0;
    let frame = 0;

    const step = () => {
      tilt += (target - tilt) * EASE;
      if (body.current) body.current.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
      frame = Math.abs(target - tilt) > 0.05 ? requestAnimationFrame(step) : 0;
    };

    const move = (event: PointerEvent) => {
      const rect = area.current?.getBoundingClientRect();
      if (!rect) return;
      const offset = (event.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2);
      target = Math.max(-1, Math.min(1, offset)) * MAX_TILT;
      frame ||= requestAnimationFrame(step);
    };

    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={area} className="flex justify-center" style={{ height: size }}>
      <div ref={body} className="origin-bottom will-change-transform">
        <Creature size={size} mood={mood} {...(label ? { label } : {})} />
      </div>
    </div>
  );
}

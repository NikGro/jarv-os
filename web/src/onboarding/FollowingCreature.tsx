import { useEffect, useRef } from 'react';
import { Creature } from '@/creature/Creature';
import type { Mood } from '@/creature/mood';

/** Wie stark das Wesen dem Zeiger nachgeht (Anteil des Abstands). */
const PULL_X = 0.35;
const PULL_Y = 0.12;
/** Wie schnell es aufholt, je Bild. */
const EASE = 0.08;
/** Wie weit es sich höchstens zur Seite neigt (Grad). */
const MAX_TILT = 12;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * Das Wesen im Onboarding: Es läuft dem Zeiger ein Stück hinterher, neigt sich in die
 * Bewegung und schaut ihn an. Bei reduzierter Bewegung bleibt es an seinem Platz.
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
    const target = { x: 0, y: 0 };
    const position = { x: 0, y: 0 };
    let frame = 0;

    const step = () => {
      const dx = target.x - position.x;
      const dy = target.y - position.y;
      position.x += dx * EASE;
      position.y += dy * EASE;
      const tilt = clamp(dx * 0.2, MAX_TILT);
      if (body.current) {
        body.current.style.transform = `translate(${position.x.toFixed(1)}px, ${position.y.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)`;
      }
      frame = Math.abs(dx) + Math.abs(dy) > 0.3 ? requestAnimationFrame(step) : 0;
    };

    const move = (event: PointerEvent) => {
      const rect = area.current?.getBoundingClientRect();
      if (!rect) return;
      const reachX = Math.max(0, Math.min(260, window.innerWidth / 2 - size / 2 - 16));
      target.x = clamp((event.clientX - (rect.left + rect.width / 2)) * PULL_X, reachX);
      target.y = clamp((event.clientY - (rect.top + rect.height / 2)) * PULL_Y, size * 0.2);
      frame ||= requestAnimationFrame(step);
    };

    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
    };
  }, [size]);

  return (
    <div ref={area} className="flex justify-center" style={{ height: size }}>
      <div ref={body} className="will-change-transform">
        <Creature size={size} mood={mood} {...(label ? { label } : {})} />
      </div>
    </div>
  );
}

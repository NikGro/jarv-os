import type { Gesture } from '@jarvos/schema';
import { useEffect, useId, useRef } from 'react';
import type { Mood } from './mood.js';

/** Ab dieser Größe bekommt das Wesen Fell-Kante, Blickverfolgung und Begleitzeichen (Zz, Funken). */
const DETAIL_SIZE = 56;
/** Wie weit die Augen dem Zeiger folgen (in Einheiten der 100er-Zeichenfläche). */
const LOOK_RANGE = 3.2;

/** Die Augen folgen dem Zeiger, ohne React neu zu rendern. */
function useLookAtPointer(enabled: boolean) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!enabled || !svg) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svg.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height * 0.45);
        const distance = Math.hypot(dx, dy) || 1;
        const reach = Math.min(distance / 300, 1) * LOOK_RANGE;
        svg.style.setProperty('--look-x', `${((dx / distance) * reach).toFixed(2)}px`);
        svg.style.setProperty('--look-y', `${((dy / distance) * reach).toFixed(2)}px`);
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
    };
  }, [enabled]);
  return ref;
}

/**
 * Das Wesen: eine eigene, rundliche Figur in der Farbe, die der Nutzer gewählt hat.
 * Jede Stimmung hat eine eigene Haltung; Bewegungen laufen über CSS und
 * entfallen bei „reduzierter Bewegung“. Rückfall, wo kein WebGL zur Verfügung steht.
 */
export function Creature2D({
  mood = 'awake',
  size = 36,
  label,
  still = false,
  gesture = null,
}: {
  mood?: Mood;
  size?: number;
  /** Eine Geste, die sich kurz über die Stimmung legt. */
  gesture?: Gesture | null;
  /** Ohne Bewegung, z. B. bei älteren Nachrichten im Verlauf. */
  still?: boolean;
  /** Beschriftung für Screenreader; ohne gilt das Wesen als Schmuck. */
  label?: string;
}) {
  const id = useId().replace(/:/g, '');
  const detailed = size >= DETAIL_SIZE;
  const ref = useLookAtPointer(detailed);
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  return (
    <svg
      ref={ref}
      className={`creature mood-${mood}${gesture ? ` gesture-${gesture}` : ''}${detailed ? ' detailed' : ''}${still ? ' still' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      {...a11y}
    >
      <defs>
        <radialGradient id={`${id}-fur`} cx="38%" cy="30%" r="75%">
          <stop offset="0%" className="fur-light" />
          <stop offset="55%" className="fur-base" />
          <stop offset="100%" className="fur-dark" />
        </radialGradient>
        {detailed && (
          <filter id={`${id}-fluff`} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
            <feDisplacementMap in="SourceGraphic" scale="2.4" />
          </filter>
        )}
      </defs>

      <ellipse className="shadow" cx="50" cy="94" rx="24" ry="3.5" />

      <g className="creature-pose">
        <g className="creature-body">
          <g className="ear ear-left">
            <path d="M27 30 C20 14 22 6 28 5 C35 6 39 17 40 24 Z" />
            <path className="ear-inner" d="M29 25 C26 16 27 11 29.5 10.5 C33 11 35 17 36 22 Z" />
          </g>
          <g className="ear ear-right">
            <path d="M73 30 C80 14 78 6 72 5 C65 6 61 17 60 24 Z" />
            <path className="ear-inner" d="M71 25 C74 16 73 11 70.5 10.5 C67 11 65 17 64 22 Z" />
          </g>
          <path
            className="torso"
            fill={`url(#${id}-fur)`}
            filter={detailed ? `url(#${id}-fluff)` : undefined}
            d="M50 17 C75 17 89 35 89 57 C89 79 73 91 50 91 C27 91 11 79 11 57 C11 35 25 17 50 17 Z"
          />
          <ellipse className="belly" cx="50" cy="71" rx="21" ry="15" />
          <ellipse className="foot" cx="36" cy="90" rx="8" ry="4" />
          <ellipse className="foot" cx="64" cy="90" rx="8" ry="4" />

          <g className="face">
            <g className="brows">
              <path d="M31 42 L42 38" />
              <path d="M69 42 L58 38" />
            </g>
            <g className="brows-focus">
              <path d="M31 40 Q36.5 37.5 42 39.5" />
              <path d="M69 40 Q63.5 37.5 58 39.5" />
            </g>
            <g className="eyes">
              <g className="blink">
                <g className="eye">
                  <ellipse cx="38" cy="51" rx="6.2" ry="7.4" />
                  <circle className="shine" cx="40" cy="48" r="2.1" />
                  <circle className="shine small" cx="36.4" cy="54" r="1" />
                </g>
                <g className="eye">
                  <ellipse cx="62" cy="51" rx="6.2" ry="7.4" />
                  <circle className="shine" cx="64" cy="48" r="2.1" />
                  <circle className="shine small" cx="60.4" cy="54" r="1" />
                </g>
              </g>
            </g>

            <g className="eyes-closed">
              <path d="M32 52 Q38 57 44 52" />
              <path d="M56 52 Q62 57 68 52" />
            </g>
            <g className="eyes-happy">
              <path d="M32 54 Q38 45 44 54" />
              <path d="M56 54 Q62 45 68 54" />
            </g>
            <ellipse className="cheek" cx="28" cy="62" rx="5" ry="3" />
            <ellipse className="cheek" cx="72" cy="62" rx="5" ry="3" />
            <path className="mouth mouth-smile" d="M45 62 Q50 66.5 55 62" />
            <path className="mouth mouth-frown" d="M45.5 65 Q50 61.5 54.5 65" />
            <ellipse className="mouth mouth-open" cx="50" cy="64" rx="3.4" ry="2.6" />
            <path className="mouth mouth-laugh" d="M44.5 61.5 Q50 70 55.5 61.5 Z" />
            <circle className="mouth mouth-o" cx="52" cy="64" r="1.8" />
          </g>
        </g>
      </g>

      {detailed && (
        <g className="extras">
          <g className="thought">
            <circle cx="80" cy="22" r="2.6" />
            <circle cx="87" cy="14" r="3.4" />
            <circle cx="95" cy="5" r="4.2" />
          </g>
          <g className="zz">
            <text x="76" y="24">
              z
            </text>
            <text x="84" y="14">
              z
            </text>
          </g>
          <g className="sparkles">
            <path d="M14 20 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 Z" />
            <path d="M84 30 l1.4 -4 l1.4 4 l4 1.4 l-4 1.4 l-1.4 4 l-1.4 -4 l-4 -1.4 Z" />
          </g>
          <g className="bulb">
            <circle className="bulb-glow" cx="50" cy="-4" r="11" />
            <path d="M50 -11 A6.5 6.5 0 0 1 54 0.5 L53 3 L47 3 L46 0.5 A6.5 6.5 0 0 1 50 -11 Z" />
            <rect className="bulb-base" x="47" y="3.6" width="6" height="2.4" rx="1" />
          </g>
          <text className="question" x="80" y="20">
            ?
          </text>
          <g className="sweat">
            <path d="M84 36 C84 36 80 42 80 44.5 A4 4 0 0 0 88 44.5 C88 42 84 36 84 36 Z" />
          </g>
        </g>
      )}
    </svg>
  );
}

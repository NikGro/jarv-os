import { FOLLOW_SIZE, observeGaze } from '@/creature/gaze';
import type { CreatureEyes, CreatureLook, Gesture } from '@jarvos/schema';
import { useEffect, useId, useRef } from 'react';
import '@/creature/creature.css';
import type { Mood } from '@/creature/mood';
import { path, silhouette, silhouettePath } from '@/creature/silhouette';

/** Ab dieser Größe bekommt das Wesen Fell-Kante und Begleitzeichen (Zz, Funken). */
const DETAIL_SIZE = 48;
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
    const unsubscribe = observeGaze((point) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svg.getBoundingClientRect();
        const dx = point.caret ? point.x * 300 : point.x - (box.left + box.width / 2);
        const dy = point.caret ? point.y * 300 : point.y - (box.top + box.height * 0.45);
        const distance = Math.hypot(dx, dy) || 1;
        const reach = Math.min(distance / 300, 1) * LOOK_RANGE;
        svg.style.setProperty('--look-x', `${((dx / distance) * reach).toFixed(2)}px`);
        svg.style.setProperty('--look-y', `${((dy / distance) * reach).toFixed(2)}px`);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [enabled]);
  return ref;
}

/** Größe der Augen je Art in der 100er-Zeichenfläche (Halbachsen quer, hoch). */
const eyeSizes: Record<CreatureEyes, [number, number]> = {
  bean: [2.6, 3.9],
  dot: [1.9, 1.9],
  round: [3.5, 3.7],
  sparkle: [3.6, 4.4],
  googly: [3.5, 3.6],
  lashes: [2.6, 3.9],
  sleepy: [2.8, 2.2],
  wide: [2.6, 3.9],
  star: [3.4, 3.4],
};

/** Zusätzlicher Abstand der Augen zur Mitte, wie im 3D-Modell. */
const eyeSpread: Partial<Record<CreatureEyes, number>> = { wide: 0.12, round: 0.02, sparkle: 0.02 };

/** Zeichenfläche: Mitte des Körpers und eine Einheit des Umrisses. */
const CX = 50;
const CY = 54;
const UNIT = 40;

/**
 * Das Wesen als 2D-Figur: derselbe Umriss wie in 3D, kleine glänzende Augen, kein Mund.
 * Jede Stimmung hat eine eigene Haltung; Bewegungen laufen über CSS und
 * entfallen bei „reduzierter Bewegung“. Rückfall, wo kein WebGL zur Verfügung steht.
 */
export function Creature2D({
  mood = 'awake',
  size = 36,
  label,
  still = false,
  gesture = null,
  look = { shape: 'round', eyes: 'bean' },
}: {
  mood?: Mood;
  size?: number;
  /** Eine Geste, die sich kurz über die Stimmung legt. */
  gesture?: Gesture | null;
  /** Ohne Bewegung, z. B. bei älteren Nachrichten im Verlauf. */
  still?: boolean;
  /** Beschriftung für Screenreader; ohne gilt das Wesen als Schmuck. */
  label?: string;
  /** Form und Augen aus dem Baukasten. */
  look?: Pick<CreatureLook, 'shape' | 'eyes'>;
}) {
  const id = useId().replace(/:/g, '');
  const detailed = size >= DETAIL_SIZE;
  const ref = useLookAtPointer(size >= FOLLOW_SIZE && !still);
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const { face } = silhouette(look.shape);
  const spread = (face.spread + (eyeSpread[look.eyes] ?? 0)) * UNIT;
  const eyeY = CY - face.y * UNIT;
  const [rx, ry] = eyeSizes[look.eyes];
  const sides = [-1, 1] as const;
  const eyeX = (side: number) => CX + side * spread;
  const arc = (side: number, dy: number) =>
    path`M${eyeX(side) - 3.2} ${eyeY} Q${eyeX(side)} ${eyeY + dy} ${eyeX(side) + 3.2} ${eyeY}`;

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

      <g className="creature-pose">
        <g className="creature-body">
          <path
            className="torso"
            fill={`url(#${id}-fur)`}
            filter={detailed ? `url(#${id}-fluff)` : undefined}
            d={silhouettePath(look.shape, CX, CY, UNIT)}
          />
          <g className="face">
            <g className="brows">
              {sides.map((side) => (
                <path
                  key={side}
                  d={path`M${eyeX(side) + side * 3.4} ${eyeY - 5} L${eyeX(side) - side * 2.6} ${eyeY - 7}`}
                />
              ))}
            </g>
            <g className="brows-focus">
              {sides.map((side) => (
                <path
                  key={side}
                  d={path`M${eyeX(side) - 3} ${eyeY - 5.6} Q${eyeX(side)} ${eyeY - 6.4} ${eyeX(side) + 3} ${eyeY - 5.6}`}
                />
              ))}
            </g>
            <g className="eyes">
              <g className="blink">
                {sides.map((side) =>
                  look.eyes === 'googly' ? (
                    <g key={side} className="eye googly">
                      <circle className="sclera" cx={eyeX(side)} cy={eyeY} r={rx} />
                      <circle cx={eyeX(side) + side * 0.6} cy={eyeY + 0.6} r={rx * 0.5} />
                    </g>
                  ) : (
                    <g key={side} className="eye">
                      <ellipse cx={eyeX(side)} cy={eyeY} rx={rx} ry={ry} />
                      <circle
                        className="shine"
                        cx={eyeX(side) + 0.8}
                        cy={eyeY - ry * 0.4}
                        r={rx * 0.32}
                      />
                    </g>
                  ),
                )}
              </g>
            </g>
            <g className="eyes-closed">
              {sides.map((side) => (
                <path key={side} d={arc(side, 2.6)} />
              ))}
            </g>
            {mood === 'loading' &&
              sides.map((side) => (
                <circle
                  key={side}
                  className="loading-eye"
                  cx={eyeX(side)}
                  cy={eyeY}
                  r="3.5"
                  strokeDasharray="15 7"
                />
              ))}
            {mood === 'working' && detailed && (
              <g className="working-screen">
                <path
                  className="frame"
                  d={path`M14 ${eyeY - 11}Q50 ${eyeY - 5} 86 ${eyeY - 11}L84 ${eyeY + 25}Q50 ${eyeY + 30} 16 ${eyeY + 25}Z`}
                />
                <path
                  className="code"
                  d={path`M22 ${eyeY - 1}Q50 ${eyeY + 3} 78 ${eyeY - 1}M22 ${eyeY + 5}Q50 ${eyeY + 9} 78 ${eyeY + 5}M22 ${eyeY + 11}Q50 ${eyeY + 15} 78 ${eyeY + 11}M22 ${eyeY + 17}Q50 ${eyeY + 21} 78 ${eyeY + 17}`}
                />
              </g>
            )}
            <g className="eyes-happy">
              {sides.map((side) => (
                <path key={side} d={arc(side, -3.4)} />
              ))}
            </g>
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

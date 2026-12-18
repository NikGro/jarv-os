import type {
  Accessory,
  CreatureEyes,
  CreatureGlasses,
  CreatureShape,
  CreatureTexture,
} from '@jarvos/schema';
import { useId, type ReactNode } from 'react';
import '@/creature/creature.css';
import { path, silhouettePath } from '@/creature/silhouette';

// Kleine Bilder für den Baukasten: ein grauer Kopf, darauf das Teil in Weiß.
// Formen und Oberflächen erscheinen in der Farbe des Wesens.

const C = 32;

/** Stern als Pfad um (`cx`, `cy`). */
function star(cx: number, cy: number, r: number, points = 5, inner = 0.48): string {
  const parts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const radius = i % 2 ? r * inner : r;
    parts.push(path`${cx + Math.cos(angle) * radius} ${cy + Math.sin(angle) * radius}`);
  }
  return `M${parts.join('L')}Z`;
}

/** Herz um (`cx`, `cy`) mit der Breite `2r`. */
function heart(cx: number, cy: number, r: number): string {
  return path`M${cx} ${cy + r * 0.85} C${cx - r * 1.4} ${cy - r * 0.1} ${cx - r * 0.7} ${cy - r * 1.15} ${cx} ${cy - r * 0.35} C${cx + r * 0.7} ${cy - r * 1.15} ${cx + r * 1.4} ${cy - r * 0.1} ${cx} ${cy + r * 0.85}Z`;
}

const sides = [-1, 1] as const;

function Head({ children, y = 34 }: { children?: ReactNode; y?: number }) {
  return (
    <>
      <circle className="icon-head" cx={C} cy={y} r={19} />
      <g className="icon-part">{children}</g>
    </>
  );
}

const eyeIcons: Record<CreatureEyes, ReactNode> = {
  bean: sides.map((s) => <ellipse key={s} cx={C + s * 7} cy={33} rx={2.4} ry={3.6} />),
  dot: sides.map((s) => <circle key={s} cx={C + s * 7} cy={33} r={1.9} />),
  round: sides.map((s) => <circle key={s} cx={C + s * 7.5} cy={33} r={3.8} />),
  sparkle: sides.map((s) => (
    <g key={s}>
      <ellipse cx={C + s * 7.5} cy={33} rx={3.8} ry={4.6} />
      <path className="icon-cut" d={star(C + s * 7.5 - 0.8, 31.8, 2.2, 4, 0.35)} />
    </g>
  )),
  googly: sides.map((s) => (
    <g key={s}>
      <circle cx={C + s * 7.5} cy={33} r={4.3} />
      <circle className="icon-cut" cx={C + s * 7.5 + s * 0.8} cy={34} r={2} />
    </g>
  )),
  lashes: sides.map((s) => (
    <g key={s}>
      <ellipse cx={C + s * 7} cy={33} rx={2.4} ry={3.6} />
      <path
        className="icon-line thin"
        d={path`M${C + s * 9} 30 l${s * 2} -2 M${C + s * 8} 29 l${s * 1} -2.6`}
      />
    </g>
  )),
  sleepy: sides.map((s) => (
    <g key={s}>
      <path d={path`M${C + s * 7 - 3} 32.5 A3 2.6 0 0 0 ${C + s * 7 + 3} 32.5 Z`} />
      <path className="icon-line thin" d={path`M${C + s * 7 - 3.6} 31.8 H${C + s * 7 + 3.6}`} />
    </g>
  )),
  wide: sides.map((s) => <ellipse key={s} cx={C + s * 11.5} cy={33} rx={2.4} ry={3.6} />),
  star: sides.map((s) => <path key={s} d={star(C + s * 7.5, 33, 4.4)} />),
};

const glassesIcons: Record<CreatureGlasses, ReactNode> = {
  none: null,
  round: (
    <g className="icon-line">
      {sides.map((s) => (
        <circle key={s} cx={C + s * 8} cy={32} r={5.6} />
      ))}
      <path d="M29.6 31 Q32 29.5 34.4 31" />
    </g>
  ),
  square: (
    <g className="icon-line">
      {sides.map((s) => (
        <rect key={s} x={C + s * 8 - 6} y={27} width={12} height={10} rx={2.4} />
      ))}
      <path d="M30 31 H34" />
    </g>
  ),
  sun: (
    <g>
      {sides.map((s) => (
        <path
          key={s}
          d={path`M${C + s * 8 - 6.4} 27.5 H${C + s * 8 + 6.4} L${C + s * 8 + 5} 35 Q${C + s * 8} 38 ${C + s * 8 - 5} 35 Z`}
        />
      ))}
      <path className="icon-line" d="M30.5 29 H33.5" />
    </g>
  ),
  heart: (
    <g>
      {sides.map((s) => (
        <path key={s} d={heart(C + s * 8.2, 32.4, 5.6)} />
      ))}
      <path className="icon-line" d="M30.5 30.5 H33.5" />
    </g>
  ),
  star: (
    <g>
      {sides.map((s) => (
        <path key={s} d={star(C + s * 8.4, 32.5, 7, 5, 0.55)} />
      ))}
    </g>
  ),
  aviator: (
    <g>
      {sides.map((s) => (
        <path
          key={s}
          d={path`M${C + s * 8 - 6.6} 27 H${C + s * 8 + 6.6} Q${C + s * 8 + 6.4} 38.5 ${C + s * 8} 38.5 Q${C + s * 8 - 6.4} 38.5 ${C + s * 8 - 6.6} 27 Z`}
        />
      ))}
      <path className="icon-line" d="M29.5 28.5 H34.5" />
    </g>
  ),
  reading: (
    <g className="icon-line">
      {sides.map((s) => (
        <rect key={s} x={C + s * 8 - 6.2} y={32} width={12.4} height={6.4} rx={3.2} />
      ))}
      <path d="M30 34 H34" />
    </g>
  ),
  monocle: (
    <g className="icon-line">
      <circle cx={C + 8} cy={32} r={6} strokeWidth={3.4} />
      <path className="thin" d="M43 36.5 Q46 44 50 45" />
    </g>
  ),
};

const accessoryIcons: Record<Accessory, ReactNode> = {
  beanie: (
    <g>
      <path d="M19 22 A13 11 0 0 1 45 22 Z" />
      <rect x={17.5} y={20} width={29} height={5} rx={2.5} />
      <circle cx={C} cy={9.5} r={3.2} />
    </g>
  ),
  beret: (
    <g transform="rotate(-12 32 16)">
      <ellipse cx={C} cy={17} rx={15} ry={5} />
      <rect x={31} y={9.5} width={2} height={4} rx={1} />
    </g>
  ),
  crown: <path d="M21 22 L20 10 L26.5 15.5 L32 7.5 L37.5 15.5 L44 10 L43 22 Z" />,
  partyhat: (
    <g>
      <path d="M25 21 L32 3.5 L39 21 Z" transform="rotate(8 32 21)" />
      <circle cx={34.5} cy={4} r={2.6} />
    </g>
  ),
  headphones: (
    <g>
      <path className="icon-line" d="M14.5 33 A17.5 18 0 0 1 49.5 33" />
      <rect x={10.5} y={28} width={7} height={13} rx={3.5} />
      <rect x={46.5} y={28} width={7} height={13} rx={3.5} />
    </g>
  ),
  sprout: (
    <g>
      <path className="icon-line" d="M32 16 V9" />
      <ellipse cx={27.5} cy={8.5} rx={4.6} ry={2.4} transform="rotate(25 27.5 8.5)" />
      <ellipse cx={36.5} cy={8.5} rx={4.6} ry={2.4} transform="rotate(-25 36.5 8.5)" />
    </g>
  ),
  halo: <ellipse className="icon-line" cx={C} cy={8.5} rx={11} ry={3.4} />,
  bow: (
    <g transform="rotate(-25 44 17)">
      <path d="M44 17 L36 12 Q34 17 36 22 Z M44 17 L52 12 Q54 17 52 22 Z" />
      <circle cx={44} cy={17} r={2.4} />
    </g>
  ),
  flower: (
    <g>
      {[0, 1, 2, 3, 4].map((i) => {
        const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
        return (
          <circle key={i} cx={45 + Math.cos(angle) * 3.6} cy={17 + Math.sin(angle) * 3.6} r={3} />
        );
      })}
      <circle className="icon-cut" cx={45} cy={17} r={1.6} />
    </g>
  ),
  scarf: (
    <g>
      <path d="M15.5 42 Q32 50 48.5 42 L47 47.5 Q32 55 17 47.5 Z" />
      <rect x={36} y={46} width={6} height={12} rx={2} transform="rotate(-10 39 52)" />
    </g>
  ),
  bowtie: (
    <g>
      <path d="M32 47 L24 42.5 L24 51.5 Z M32 47 L40 42.5 L40 51.5 Z" />
      <circle cx={C} cy={47} r={2.3} />
    </g>
  ),
  blush: (
    <g opacity={0.85}>
      {sides.map((s) => (
        <ellipse key={s} cx={C + s * 10} cy={39} rx={4} ry={2.4} />
      ))}
    </g>
  ),
  freckles: (
    <g>
      {sides.map((s) =>
        [
          [8, 37],
          [11, 38.5],
          [9.5, 40.5],
        ].map(([dx, y]) => (
          <circle key={String(s * (dx ?? 0))} cx={C + s * (dx ?? 0)} cy={y} r={1} />
        )),
      )}
    </g>
  ),
};

/** Kopf mit zwei kleinen Augen, damit Extras und Brillen einen Bezug haben. */
const plainEyes = sides.map((s) => (
  <ellipse key={s} className="icon-eye" cx={C + s * 7} cy={34} rx={1.8} ry={2.6} />
));

export type OptionKind =
  | { kind: 'shape'; option: CreatureShape }
  | { kind: 'eyes'; option: CreatureEyes }
  | { kind: 'glasses'; option: CreatureGlasses }
  | { kind: 'accessory'; option: Accessory | null }
  | { kind: 'texture'; option: CreatureTexture };

/** Vorschaubild einer Möglichkeit im Baukasten. */
export function OptionIcon(props: OptionKind & { size?: number }) {
  const id = useId().replace(/:/g, '');
  const size = props.size ?? 56;
  let content: ReactNode;
  switch (props.kind) {
    case 'shape':
      content = <path className="icon-body" d={silhouettePath(props.option, C, C + 1, 25)} />;
      break;
    case 'eyes':
      content = <Head>{eyeIcons[props.option]}</Head>;
      break;
    case 'glasses':
      content = (
        <Head>
          {props.option === 'none' && plainEyes}
          {glassesIcons[props.option]}
        </Head>
      );
      break;
    case 'accessory':
      content = <Head>{props.option ? accessoryIcons[props.option] : null}</Head>;
      break;
    case 'texture':
      content = <TextureIcon id={id} texture={props.option} />;
      break;
  }
  return (
    <svg className="option-icon" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      {content}
    </svg>
  );
}

const fuzz: Partial<Record<CreatureTexture, { frequency: number; scale: number }>> = {
  fluffy: { frequency: 0.9, scale: 3.2 },
  shaggy: { frequency: 0.55, scale: 6 },
  plush: { frequency: 1.6, scale: 1.6 },
};

/** Kugel in der Farbe des Wesens mit der jeweiligen Oberfläche. */
function TextureIcon({ id, texture }: { id: string; texture: CreatureTexture }) {
  const hair = fuzz[texture];
  const shiny = texture === 'smooth';
  return (
    <>
      <defs>
        <radialGradient id={`${id}-shade`} cx="38%" cy="32%" r="72%">
          <stop offset="0%" className={shiny ? 'icon-gloss' : 'fur-light'} />
          <stop offset={shiny ? '30%' : '55%'} className="fur-base" />
          <stop offset="100%" className="fur-dark" />
        </radialGradient>
        {hair && (
          <filter id={`${id}-hair`} x="-15%" y="-15%" width="130%" height="130%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency={hair.frequency}
              numOctaves="2"
              seed="3"
            />
            <feDisplacementMap in="SourceGraphic" scale={hair.scale} />
          </filter>
        )}
      </defs>
      <circle
        className="icon-texture"
        cx={C}
        cy={C}
        r={23}
        fill={`url(#${id}-shade)`}
        filter={hair ? `url(#${id}-hair)` : undefined}
      />
      {shiny && (
        <ellipse
          className="icon-highlight"
          cx={24}
          cy={21}
          rx={6}
          ry={3.6}
          transform="rotate(-30 24 21)"
        />
      )}
    </>
  );
}

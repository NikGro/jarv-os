import type { CreatureShape } from '@jarvos/schema';

// Bewusst ohne three.js: 3D-Körper, 2D-Figur und die Vorschaubilder im Baukasten nutzen dieselben Umrisse.

/** Vorzeichenbehafteter Abstand zum Umriss: negativ innen, positiv außen. */
type Sdf = (x: number, y: number) => number;

const circle =
  (cx: number, cy: number, r: number): Sdf =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - r;

/** Ellipse mit Halbachsen `a` (quer) und `b` (längs), um `rotation` gedreht; Abstand angenähert. */
const ellipse =
  (cx: number, cy: number, a: number, b: number, rotation = 0): Sdf =>
  (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    return (Math.hypot((c * dx + s * dy) / a, (-s * dx + c * dy) / b) - 1) * Math.min(a, b);
  };

/** Dreieck mit abgerundeten Ecken (Abstand nach Inigo Quilez). */
const triangle =
  (points: [number, number][], round: number): Sdf =>
  (x, y) => {
    const [p0, p1, p2] = points as [[number, number], [number, number], [number, number]];
    const edges = [
      [p0, p1],
      [p1, p2],
      [p2, p0],
    ] as const;
    const e0 = [p1[0] - p0[0], p1[1] - p0[1]];
    const e2 = [p0[0] - p2[0], p0[1] - p2[1]];
    const orientation = Math.sign((e0[0] ?? 0) * (e2[1] ?? 0) - (e0[1] ?? 0) * (e2[0] ?? 0));
    let distance = Infinity;
    let side = Infinity;
    for (const [a, b] of edges) {
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const vx = x - a[0];
      const vy = y - a[1];
      const h = Math.min(Math.max((vx * ex + vy * ey) / (ex * ex + ey * ey), 0), 1);
      distance = Math.min(distance, (vx - ex * h) ** 2 + (vy - ey * h) ** 2);
      side = Math.min(side, orientation * (vx * ey - vy * ex));
    }
    return Math.sqrt(distance) * (side > 0 ? -1 : 1) - round;
  };

/** Herz mit der Spitze unten (Abstand nach Inigo Quilez). */
const heart =
  (scale: number, offset: number, round: number): Sdf =>
  (x, y) => {
    const px = Math.abs(x) / scale;
    const py = (y + offset) / scale;
    let d: number;
    if (py + px > 1) d = Math.hypot(px - 0.25, py - 0.75) - Math.SQRT2 / 4;
    else {
      const m = 0.5 * Math.max(px + py, 0);
      d =
        Math.sqrt(Math.min(px * px + (py - 1) ** 2, (px - m) ** 2 + (py - m) ** 2)) *
        Math.sign(px - py);
    }
    return d * scale - round;
  };

/** Umriss als Radius je Winkel. Der Wert ist kein echter Abstand, aber das Vorzeichen stimmt. */
const polar =
  (radius: (angle: number) => number): Sdf =>
  (x, y) =>
    Math.hypot(x, y) - radius(Math.atan2(y, x));

/** Weiche Vereinigung: Teile wachsen mit einer Rundung der Größe `k` zusammen. */
function blend(k: number, ...parts: Sdf[]): Sdf {
  return (x, y) =>
    parts.reduce((a, part) => {
      const b = part(x, y);
      const h = Math.max(k - Math.abs(a - b), 0) / k;
      return Math.min(a, b) - h * h * k * 0.25;
    }, Infinity);
}

const mirrored = (make: (side: number) => Sdf): Sdf[] => [make(-1), make(1)];

/** Wo das Gesicht sitzt: Höhe der Augen und ihr Abstand zur Mitte. */
export interface Face {
  y: number;
  spread: number;
}

interface ShapeDesign {
  sdf: Sdf;
  face: Face;
  /** Dicke von vorn nach hinten im Verhältnis zum Umriss. */
  depth: number;
}

const designs: Record<CreatureShape, ShapeDesign> = {
  round: { sdf: circle(0, 0, 0.96), face: { y: 0.06, spread: 0.27 }, depth: 0.92 },
  squircle: {
    sdf: (x, y) => (Math.abs(x) ** 4 + Math.abs(y) ** 4) ** 0.25 - 0.88,
    face: { y: 0.06, spread: 0.28 },
    depth: 0.8,
  },
  pill: {
    sdf: (x, y) => Math.hypot(Math.max(Math.abs(x) - 0.34, 0), y) - 0.7,
    face: { y: 0.04, spread: 0.3 },
    depth: 0.72,
  },
  drop: {
    sdf: blend(
      0.5,
      circle(0, -0.16, 0.82),
      triangle(
        [
          [-0.3, 0.3],
          [0.3, 0.3],
          [0, 0.86],
        ],
        0.08,
      ),
    ),
    face: { y: -0.08, spread: 0.26 },
    depth: 0.9,
  },
  triangle: {
    sdf: triangle(
      [
        [0, 0.66],
        [-0.8, -0.56],
        [0.8, -0.56],
      ],
      0.26,
    ),
    face: { y: -0.16, spread: 0.24 },
    depth: 0.72,
  },
  heart: { sdf: heart(1.62, 0.84, 0.2), face: { y: 0.12, spread: 0.28 }, depth: 0.78 },
  cloud: {
    sdf: blend(
      0.16,
      circle(0, -0.12, 0.66),
      ...mirrored((side) => circle(side * 0.56, -0.22, 0.46)),
      circle(-0.26, 0.3, 0.48),
      circle(0.3, 0.36, 0.52),
    ),
    face: { y: 0.0, spread: 0.27 },
    depth: 0.78,
  },
  flower: {
    sdf: blend(
      0.22,
      circle(0, 0, 0.66),
      ...[0, 1, 2, 3, 4].map((i) => {
        const angle = Math.PI / 2 + (i / 5) * Math.PI * 2;
        return circle(Math.cos(angle) * 0.5, Math.sin(angle) * 0.5, 0.42);
      }),
    ),
    face: { y: 0.04, spread: 0.26 },
    depth: 0.8,
  },
  star: {
    sdf: polar((angle) => 0.68 + 0.36 * (0.5 + 0.5 * Math.cos(5 * (angle - Math.PI / 2))) ** 1.6),
    face: { y: 0.0, spread: 0.2 },
    depth: 0.7,
  },
  bear: {
    sdf: blend(0.12, circle(0, -0.1, 0.86), ...mirrored((side) => circle(side * 0.6, 0.6, 0.27))),
    face: { y: -0.02, spread: 0.27 },
    depth: 0.92,
  },
  cat: {
    sdf: blend(
      0.14,
      circle(0, -0.1, 0.86),
      ...mirrored((side) =>
        triangle(
          [
            [side * 0.82, 0.22],
            [side * 0.3, 0.58],
            [side * 0.72, 0.98],
          ],
          0.06,
        ),
      ),
    ),
    face: { y: -0.02, spread: 0.27 },
    depth: 0.92,
  },
  bunny: {
    sdf: blend(
      0.14,
      circle(0, -0.2, 0.8),
      ...mirrored((side) => ellipse(side * 0.3, 0.8, 0.21, 0.42, -side * 0.34)),
    ),
    face: { y: -0.14, spread: 0.26 },
    depth: 0.9,
  },
};

/** Auflösung der Radius-Tabelle je Umriss. */
const SAMPLES = 720;
const tables = new Map<CreatureShape, Float32Array>();

/** Erster Austritt eines Strahls aus der Mitte: erst grob tasten, dann genau eingrenzen. */
function exit(sdf: Sdf, angle: number): number {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let inside = 0;
  let outside = 0.02;
  while (outside < 2.5 && sdf(dx * outside, dy * outside) < 0) {
    inside = outside;
    outside += 0.02;
  }
  for (let i = 0; i < 16; i++) {
    const mid = (inside + outside) / 2;
    if (sdf(dx * mid, dy * mid) < 0) inside = mid;
    else outside = mid;
  }
  return (inside + outside) / 2;
}

function table(shape: CreatureShape): Float32Array {
  let radii = tables.get(shape);
  if (!radii) {
    const { sdf } = designs[shape];
    radii = new Float32Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) radii[i] = exit(sdf, (i / SAMPLES) * Math.PI * 2);
    tables.set(shape, radii);
  }
  return radii;
}

/** Raster für den weichgezeichneten Abstand: Ausdehnung, Auflösung, Radius der Weichzeichnung. */
const FIELD_EXTENT = 1.5;
const FIELD_SIZE = 192;
const BLUR = 0.22;
const fields = new Map<CreatureShape, (x: number, y: number) => number>();

/** Mittelt den Abstand über eine Scheibe und legt ihn in ein Raster, das zwischen Punkten interpoliert. */
function softField(shape: CreatureShape): (x: number, y: number) => number {
  const cached = fields.get(shape);
  if (cached) return cached;
  const { sdf } = designs[shape];
  const offsets: [number, number][] = [[0, 0]];
  for (const [ring, count] of [
    [BLUR / 2, 6],
    [BLUR, 10],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      offsets.push([Math.cos(angle) * ring, Math.sin(angle) * ring]);
    }
  }
  const step = (FIELD_EXTENT * 2) / (FIELD_SIZE - 1);
  const grid = new Float32Array(FIELD_SIZE * FIELD_SIZE);
  for (let j = 0; j < FIELD_SIZE; j++) {
    for (let i = 0; i < FIELD_SIZE; i++) {
      const x = -FIELD_EXTENT + i * step;
      const y = -FIELD_EXTENT + j * step;
      let sum = 0;
      for (const [dx, dy] of offsets) sum += sdf(x + dx, y + dy);
      grid[j * FIELD_SIZE + i] = sum / offsets.length;
    }
  }
  const at = (i: number, j: number) =>
    grid[
      Math.min(Math.max(j, 0), FIELD_SIZE - 1) * FIELD_SIZE +
        Math.min(Math.max(i, 0), FIELD_SIZE - 1)
    ] ?? 1;
  const field = (x: number, y: number) => {
    const u = (x + FIELD_EXTENT) / step;
    const v = (y + FIELD_EXTENT) / step;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const top = at(i, j) * (1 - fu) + at(i + 1, j) * fu;
    const bottom = at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu;
    return top * (1 - fv) + bottom * fv;
  };
  fields.set(shape, field);
  return field;
}

/** Ein Umriss: Radius je Winkel, Gesicht und Dicke. */
export interface Silhouette {
  /** Abstand des Umrisses von der Mitte in Richtung `angle` (Bogenmaß, 0 = rechts, π/2 = oben). */
  radius: (angle: number) => number;
  /** Innen oder außen. */
  inside: (x: number, y: number) => boolean;
  /** Abstand zum Umriss, innen negativ (bei manchen Formen nur angenähert). */
  distance: (x: number, y: number) => number;
  /**
   * Weichgezeichneter Abstand: wie `distance`, aber ohne Knick entlang der Mittelachse.
   * Daraus wölbt sich der 3D-Körper, ohne Grate zu zeigen.
   */
  softDistance: (x: number, y: number) => number;
  face: Face;
  depth: number;
  top: number;
  bottom: number;
  /** Größte Breite zur Seite. */
  width: number;
}

export function silhouette(shape: CreatureShape): Silhouette {
  const radii = table(shape);
  const design = designs[shape];
  const radius = (angle: number) => {
    const turn = angle / (Math.PI * 2);
    const position = (turn - Math.floor(turn)) * SAMPLES;
    const i = Math.floor(position);
    const a = radii[i % SAMPLES] ?? 1;
    const b = radii[(i + 1) % SAMPLES] ?? 1;
    return a + (b - a) * (position - i);
  };
  let width = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const angle = (i / SAMPLES) * Math.PI * 2;
    width = Math.max(width, Math.abs(Math.cos(angle)) * (radii[i] ?? 0));
  }
  return {
    radius,
    inside: (x, y) => Math.hypot(x, y) < radius(Math.atan2(y, x)),
    distance: design.sdf,
    // Das Raster ist teuer und nur für den 3D-Körper nötig; es entsteht beim ersten Gebrauch.
    softDistance: (x, y) => softField(shape)(x, y),
    face: design.face,
    depth: design.depth,
    top: radius(Math.PI / 2),
    bottom: -radius(-Math.PI / 2),
    width,
  };
}

/**
 * Der Umriss als SVG-Pfad in einer Zeichenfläche: Mitte bei (`cx`, `cy`), eine Einheit = `scale`.
 */
export function silhouettePath(
  shape: CreatureShape,
  cx: number,
  cy: number,
  scale: number,
): string {
  const { radius } = silhouette(shape);
  const steps = 120;
  const points: string[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const r = radius(angle) * scale;
    points.push(
      `${(cx + Math.cos(angle) * r).toFixed(2)} ${(cy - Math.sin(angle) * r).toFixed(2)}`,
    );
  }
  return `M${points.join('L')}Z`;
}

/** Baut einen SVG-Pfad aus einer Vorlage; Zahlen werden auf zwei Stellen gerundet. */
export function path(strings: TemplateStringsArray, ...values: number[]): string {
  return strings.reduce((out, part, i) => {
    const value = values[i];
    return out + part + (value === undefined ? '' : String(Math.round(value * 100) / 100));
  }, '');
}

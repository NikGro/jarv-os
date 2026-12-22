import type { CreatureEyes, CreatureGlasses } from '@jarvos/schema';
import {
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { Fur } from '@/creature/three/fur';
import { placeFacing, type Surface } from '@/creature/three/surface';

/** Teile mit Fell bestehen aus der Haut und den Schalen darüber. */
export function furMeshes(fur: Fur): Mesh[] {
  return [new Mesh(fur.skinGeometry, fur.skin), new Mesh(fur.shellGeometry, fur.shells)];
}

export function material(color: string, roughness = 0.7, metalness = 0): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

/** Glänzend wie ein lackierter Knopf. */
function glossy(color: string): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color,
    roughness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
}

/** Ein geschlossener Umriss in der Ebene (Brillengläser, Sternaugen). */
type Outline = Vector2[];

function sampled(steps: number, point: (t: number) => [number, number]): Outline {
  return Array.from({ length: steps }, (_, i) => new Vector2(...point((i / steps) * Math.PI * 2)));
}

const outlines = {
  circle: (r: number) => sampled(48, (t) => [Math.cos(t) * r, Math.sin(t) * r]),
  rounded: (w: number, h: number, power = 5) =>
    sampled(64, (t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);
      return [
        w * Math.sign(c) * Math.abs(c) ** (2 / power),
        h * Math.sign(s) * Math.abs(s) ** (2 / power),
      ];
    }),
  /** Unten schmaler, oben breiter, wie eine klassische Sonnenbrille. */
  shades: (w: number, h: number) =>
    sampled(64, (t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);
      const x = w * Math.sign(c) * Math.abs(c) ** 0.45;
      const y = h * Math.sign(s) * Math.abs(s) ** 0.6;
      return [x * (y < 0 ? 0.82 + 0.18 * (1 + y / h) : 1), y];
    }),
  heart: (r: number) =>
    sampled(72, (t) => {
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [(x / 16) * r, ((y + 2) / 16) * r];
    }),
  star: (r: number) =>
    sampled(80, (t) => {
      const radius = r * (0.62 + 0.38 * (0.5 + 0.5 * Math.cos(5 * (t - Math.PI / 2))) ** 1.4);
      return [Math.cos(t) * radius, Math.sin(t) * radius];
    }),
};

function shapeOf(outline: Outline): Shape {
  return new Shape(outline);
}

/** Ein Rahmen entlang eines Umrisses. */
function frame(outline: Outline, thickness: number, mat: Material): Mesh {
  const curve = new CatmullRomCurve3(
    outline.map((p) => new Vector3(p.x, p.y, 0)),
    true,
  );
  return new Mesh(new TubeGeometry(curve, outline.length * 2, thickness, 8, true), mat);
}

// ---------- Augen ----------

interface EyeDesign {
  /** Zusätzlicher Abstand zur Mitte. */
  spread: number;
  build(side: number, materials: EyeMaterials): Object3D[];
}

interface EyeMaterials {
  dark: MeshPhysicalMaterial;
  shine: MeshBasicMaterial;
  white: MeshPhysicalMaterial;
  iris: MeshStandardMaterial;
}

function ball(radius: number, scale: [number, number, number], mat: Material): Mesh {
  const mesh = new Mesh(new SphereGeometry(radius, 24, 18), mat);
  mesh.scale.set(...scale);
  return mesh;
}

function dot(radius: number, x: number, y: number, z: number, mat: Material): Mesh {
  const mesh = new Mesh(new SphereGeometry(radius, 12, 8), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

function bean(side: number, { dark, shine }: EyeMaterials): Object3D[] {
  return [
    ball(0.062, [0.86, 1.3, 0.62], dark),
    dot(0.017, -side * 0.012 + 0.012, 0.035, 0.04, shine),
  ];
}

const eyeDesigns: Record<CreatureEyes, EyeDesign> = {
  bean: { spread: 0, build: bean },
  dot: {
    spread: 0,
    build: (_, { dark, shine }) => [
      ball(0.042, [1, 1, 0.6], dark),
      dot(0.011, 0.012, 0.016, 0.026, shine),
    ],
  },
  round: {
    spread: 0.02,
    build: (side, { dark, shine }) => [
      ball(0.086, [1, 1.06, 0.56], dark),
      dot(0.026, -side * 0.02 + 0.02, 0.034, 0.05, shine),
      dot(0.012, -0.022, -0.032, 0.05, shine),
    ],
  },
  sparkle: {
    spread: 0.02,
    build: (side, { dark, shine, iris }) => {
      const ring = new Mesh(new CircleGeometry(0.06, 32), iris);
      ring.scale.set(1, 1.2, 1);
      ring.position.z = 0.054;
      const pupil = new Mesh(new CircleGeometry(0.03, 24), dark);
      pupil.scale.set(1, 1.2, 1);
      pupil.position.z = 0.056;
      return [
        ball(0.09, [0.96, 1.2, 0.6], dark),
        ring,
        pupil,
        dot(0.025, -side * 0.025 + 0.012, 0.045, 0.066, shine),
        dot(0.013, -0.028, -0.04, 0.066, shine),
        dot(0.008, 0.04, -0.018, 0.066, shine),
      ];
    },
  },
  googly: {
    spread: 0.02,
    build: (side, { dark, white }) => [
      ball(0.085, [1, 1.05, 0.62], white),
      dot(0.042, side * 0.012, -0.012, 0.042, dark),
    ],
  },
  lashes: {
    spread: 0,
    build: (side, materials) => {
      const lashes = [0.35, 0.7, 1.05].map((angle) => {
        const lash = new Mesh(new CylinderGeometry(0.007, 0.01, 0.05, 6), materials.dark);
        const a = Math.PI / 2 - side * angle;
        lash.position.set(Math.cos(a) * 0.075, Math.sin(a) * 0.1, 0.012);
        lash.rotation.z = a - Math.PI / 2;
        return lash;
      });
      return [...bean(side, materials), ...lashes];
    },
  },
  sleepy: {
    spread: 0,
    build: (_, { dark, shine }) => {
      // Halb geschlossen: eine flache Bohne unter einem Lid
      const eye = ball(0.062, [0.95, 0.7, 0.6], dark);
      eye.position.y = -0.015;
      const lid = new Mesh(new TorusGeometry(0.06, 0.011, 6, 20, Math.PI), dark);
      lid.scale.set(1.05, 0.3, 1);
      lid.rotation.z = Math.PI;
      lid.position.set(0, 0.03, 0.02);
      return [eye, lid, dot(0.01, 0.015, 0.002, 0.034, shine)];
    },
  },
  wide: { spread: 0.12, build: bean },
  star: {
    spread: 0.02,
    build: (side, { dark, shine }) => {
      const geometry = new ExtrudeGeometry(shapeOf(outlines.star(0.09)), {
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 3,
      });
      return [new Mesh(geometry, dark), dot(0.016, -side * 0.02 + 0.01, 0.03, 0.05, shine)];
    },
  },
};

/** Die Augen sind für ein Wesen dieser Größe gestaltet und werden gemeinsam vergrößert. */
export const EYE_SCALE = 1.4;

export interface Eyes {
  /** Die offenen Augen, je eine Gruppe für links und rechts. */
  eyes: Group[];
  /** Mitte der Augen auf dem Gesicht. */
  centers: [number, number][];
  iris: MeshStandardMaterial;
  /** Das Dunkle der Augen; auf sehr dunklem Fell wird es hell. */
  dark: MeshPhysicalMaterial;
}

export function createEyes(kind: CreatureEyes, surface: Surface): Eyes {
  const design = eyeDesigns[kind];
  const materials: EyeMaterials = {
    dark: glossy(kind === 'sparkle' ? '#1d1530' : '#120c0a'),
    // Nur ein leiser Schimmer statt weißer Glanzpunkte
    shine: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28 }),
    white: glossy('#fbfbf8'),
    iris: material('#4fb3a9', 0.3),
  };
  const { y, spread } = surface.face;
  const centers = [-1, 1].map((side): [number, number] => [side * (spread + design.spread), y]);
  const eyes = centers.map(([x], i) => {
    const side = i === 0 ? -1 : 1;
    const eye = new Group();
    eye.add(...design.build(side, materials));
    eye.scale.setScalar(EYE_SCALE);
    const { position, normal } = surface.onFace(x, y, -0.01);
    return placeFacing(eye, position, normal);
  });
  return { eyes, centers, iris: materials.iris, dark: materials.dark };
}

// ---------- Brillen ----------

const LENS = 0.17;

interface GlassesDesign {
  outline: Outline;
  frame: string;
  lens: { color: string; opacity: number };
  /** Breite des Rahmens; ohne Angabe die übliche. */
  thickness?: number;
  /** Nur ein Glas, rechts. */
  single?: boolean;
}

const glassesDesigns: Record<Exclude<CreatureGlasses, 'none'>, GlassesDesign> = {
  round: {
    outline: outlines.circle(LENS),
    frame: '#3b2a22',
    lens: { color: '#ffffff', opacity: 0.12 },
  },
  square: {
    outline: outlines.rounded(LENS * 1.1, LENS * 0.88),
    frame: '#1d1a1f',
    lens: { color: '#ffffff', opacity: 0.12 },
  },
  sun: {
    outline: outlines.shades(LENS * 1.15, LENS * 0.85),
    frame: '#141318',
    lens: { color: '#16161d', opacity: 0.92 },
  },
  heart: {
    outline: outlines.heart(LENS * 1.15),
    frame: '#d6336c',
    lens: { color: '#ff7aa8', opacity: 0.55 },
  },
  star: {
    outline: outlines.star(LENS * 1.3),
    frame: '#e9b308',
    lens: { color: '#ffd84d', opacity: 0.4 },
  },
  aviator: {
    outline: outlines.shades(LENS * 1.25, LENS * 1.0),
    frame: '#c9a227',
    lens: { color: '#5b4a2e', opacity: 0.6 },
  },
  reading: {
    outline: outlines.rounded(LENS * 1.15, LENS * 0.62),
    frame: '#7a2e2e',
    lens: { color: '#ffffff', opacity: 0.12 },
  },
  monocle: {
    outline: outlines.circle(LENS * 1.1),
    frame: '#141318',
    lens: { color: '#ffffff', opacity: 0.12 },
    thickness: 0.028,
    single: true,
  },
};

export function createGlasses(
  kind: CreatureGlasses,
  surface: Surface,
  centers: [number, number][],
  color?: string,
) {
  if (kind === 'none') return null;
  const design = glassesDesigns[kind];
  const group = new Group();
  const frameMaterial = material(color ?? design.frame, 0.35, 0.25);
  const lensMaterial = new MeshPhysicalMaterial({
    color: design.lens.color,
    roughness: 0.1,
    clearcoat: 1,
    transparent: true,
    opacity: design.lens.opacity,
    depthWrite: false,
  });
  const lift = 0.07;
  const lenses = design.single ? centers.slice(1) : centers;
  for (const [x, y] of lenses) {
    const holder = new Group();
    const glass = new Mesh(new ShapeGeometry(shapeOf(design.outline)), lensMaterial);
    glass.position.z = -0.004;
    holder.add(frame(design.outline, design.thickness ?? 0.014, frameMaterial), glass);
    const { position, normal } = surface.onFace(x, y, lift);
    group.add(placeFacing(holder, position, normal));
  }
  const [left, right] = centers as [[number, number], [number, number]];
  if (design.single) {
    // Kette vom Monokel zur Seite hinunter
    const x = right[0] + LENS * 0.8;
    const y = right[1] - LENS * 0.7;
    group.add(
      surface.stroke(
        [
          [x, y],
          [x + 0.12, y - 0.2],
          [x + 0.3, y - 0.18],
        ],
        0.009,
        frameMaterial,
        lift * 0.5,
      ),
    );
  } else {
    const inner = right[0] - LENS * 1.05;
    group.add(
      surface.stroke(
        [
          [-inner, left[1] + 0.02],
          [0, left[1] + 0.05],
          [inner, right[1] + 0.02],
        ],
        0.013,
        frameMaterial,
        lift,
      ),
    );
  }
  return group;
}

/** Gibt Geometrien, Materialien und Texturen eines Teilbaums frei. */
export function disposeTree(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Sprite)) return;
    const { geometry, material } = object as Mesh;
    geometries.add(geometry);
    for (const m of Array.isArray(material) ? material : [material]) materials.add(m);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const m of materials) {
    if (m instanceof MeshBasicMaterial || m instanceof SpriteMaterial) m.map?.dispose();
    if (m instanceof MeshStandardMaterial) m.bumpMap?.dispose();
    m.dispose();
  }
}

import type { Accessory, CreatureEyes, CreatureGlasses } from '@jarvos/schema';
import {
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  RedFormat,
  RepeatWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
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
import { placeFacing, placeUpright, type Surface } from '@/creature/three/surface';

/** Teile mit Fell bestehen aus der Haut und den Schalen darüber. */
export function furMeshes(fur: Fur): Mesh[] {
  return [new Mesh(fur.skinGeometry, fur.skin), new Mesh(fur.shellGeometry, fur.shells)];
}

function material(color: string, roughness = 0.7, metalness = 0): MeshStandardMaterial {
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

// ---------- Extras ----------

// Tileable crossed threads. A height map keeps the chosen fabric colour intact.
export function fabric(color: string) {
  const size = 128;
  const pixels = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (Math.PI * x) / 8,
        v = (Math.PI * y) / 8;
      const thread = Math.cos(u) * Math.cos(v);
      pixels[y * size + x] = Math.round(
        128 + 62 * thread + 22 * Math.cos(2 * u) + 16 * Math.cos(2 * v + Math.sin(u)),
      );
    }
  const weave = new DataTexture(pixels, size, size, RedFormat);
  weave.wrapS = weave.wrapT = RepeatWrapping;
  weave.repeat.set(6, 3);
  weave.generateMipmaps = true;
  weave.magFilter = LinearFilter;
  weave.minFilter = LinearMipmapLinearFilter;
  weave.needsUpdate = true;
  return new MeshStandardMaterial({ color, bumpMap: weave, bumpScale: 0.018, roughness: 0.91 });
}
export interface AccessoryMaterials {
  color: string | undefined;
  /** Stoff in der Gegenfarbe des Wesens (Mützen, Schal). */
  trim: MeshStandardMaterial;
}

/** Richtung in der Körperebene (`angle` wie beim Umriss) mit etwas Neigung nach vorn. */
function around(angle: number, forward: number): Vector3 {
  return new Vector3(Math.cos(angle), Math.sin(angle), forward).normalize();
}

/** Der Scheitel: oben, leicht nach vorn, zwischen eventuellen Ohren. */
function crownPoint(surface: Surface, lift = 0) {
  return surface.onFur(around(Math.PI / 2, 0.18), lift);
}

function onTop(object: Object3D, surface: Surface, lift = 0, tilt = 0): Object3D {
  const { position, normal } = crownPoint(surface, lift);
  placeUpright(object, position, normal);
  object.rotateZ(tilt);
  return object;
}

function beanie(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const group = new Group();
  const cap = new Mesh(new SphereGeometry(0.4, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), trim);
  cap.scale.set(1, 0.95, 1);
  const brim = new Mesh(new TorusGeometry(0.4, 0.07, 12, 48), trim);
  brim.rotation.x = Math.PI / 2;
  const pompom = new Mesh(new SphereGeometry(0.11, 20, 14), fabric('#fff6ec'));
  pompom.position.y = 0.42;
  group.add(cap, brim, pompom);
  return onTop(group, surface, -0.1, -0.12);
}

function beret(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const group = new Group();
  const disc = new Mesh(new SphereGeometry(0.44, 40, 16), trim);
  disc.scale.set(1, 0.26, 1);
  const stem = new Mesh(new CylinderGeometry(0.02, 0.03, 0.08, 10), trim);
  stem.position.y = 0.13;
  group.add(disc, stem);
  return onTop(group, surface, 0.0, 0.3);
}

function crown(surface: Surface, color?: string): Object3D {
  const group = new Group();
  const gold = material(color ?? '#e4a43c', 0.32, 0.46);
  const polished = material(color ?? '#ffda89', 0.2, 0.47);
  polished.color.multiplyScalar(1.25);
  const gem = new MeshPhysicalMaterial({
    color: '#197fa2',
    roughness: 0.14,
    metalness: 0.21,
    clearcoat: 1,
    flatShading: true,
  });
  // A continuous flared circlet with high central points, shallow scallops and a rolled edge.
  const sides = 144;
  const band = new CylinderGeometry(0.33, 0.31, 1, sides, 5, true);
  const position = band.getAttribute('position');
  const rim: Vector3[] = [];
  for (let i = 0; i < position.count; i++) {
    const angle = ((i % (sides + 1)) * 2 * Math.PI) / sides;
    const t = position.getY(i) + 0.5;
    const peak = ((1 + Math.cos(6 * angle)) / 2) ** 2;
    const height = 0.15 + peak * (0.146 + 0.046 * Math.cos(3 * angle));
    const radius = 0.302 - 0.014 * Math.sin(t * Math.PI) + 0.04 * t * peak;
    const x = Math.sin(angle) * radius,
      z = Math.cos(angle) * radius;
    position.setXYZ(i, x, t * height, z);
    if (i < sides) rim.push(new Vector3(x, height, z));
  }
  band.computeVertexNormals();
  gold.side = DoubleSide;
  group.add(new Mesh(band, gold));
  group.add(
    new Mesh(new TubeGeometry(new CatmullRomCurve3(rim, true), sides, 0.012, 8, true), polished),
  );
  for (const [radius, y] of [
    [0.302, 0.01],
    [0.293, 0.057],
  ] as const) {
    const edge = new Mesh(new TorusGeometry(radius, 0.013, 8, 64), polished);
    edge.rotation.x = Math.PI / 2;
    edge.position.y = y;
    group.add(edge);
  }
  const bead = new SphereGeometry(0.027, 12, 8);
  const stone = new OctahedronGeometry(0.049);
  const bezel = new TorusGeometry(0.05, 0.009, 8, 24);
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const point = new Group();
    point.rotation.y = angle;
    const tip = new Mesh(bead, polished);
    tip.position.set(0, i % 2 ? 0.25 : 0.342, 0.342);
    const jewel = new Mesh(stone, gem);
    const setting = new Mesh(bezel, polished);
    for (const piece of [jewel, setting]) {
      piece.scale.set(0.84, 1.26, 0.7);
      piece.position.set(0, 0.144, 0.308);
      piece.rotation.x = 0.12;
    }
    point.add(tip, jewel, setting);
    group.add(point);
  }
  return onTop(group, surface, -0.032, -0.12);
}

function partyhat(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const group = new Group();
  const cone = new Mesh(new ConeGeometry(0.22, 0.52, 32), trim);
  cone.position.y = 0.26;
  const stripe = material('#fff6ec', 0.8);
  for (const [y, r] of [
    [0.1, 0.18],
    [0.28, 0.105],
  ] as const) {
    const ring = new Mesh(new TorusGeometry(r, 0.022, 8, 32), stripe);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  const pompom = new Mesh(new SphereGeometry(0.07, 16, 12), fabric('#ffc83d'));
  pompom.position.y = 0.54;
  group.add(cone, pompom);
  return onTop(group, surface, -0.04, -0.22);
}

function headphones(surface: Surface, color?: string): Object3D {
  const dark = material(color ?? '#2b2b33', 0.45, 0.2);
  const cushion = fabric('#4a4a55');
  const { outline } = surface;
  const lift = surface.furLength * 0.85 + 0.05;
  // Bügel über den geglätteten Umriss, damit er nicht jeder Ohrenbeuge folgt
  const smoothed = (angle: number) => {
    let sum = 0;
    for (let i = -6; i <= 6; i++) sum += outline.radius(angle + i * 0.06);
    return Math.min(sum / 13, outline.radius(Math.PI / 2) + 0.12);
  };
  const start = 0.22;
  const points = Array.from({ length: 25 }, (_, i) => {
    const angle = start + (i / 24) * (Math.PI - 2 * start);
    const r = smoothed(angle) + lift;
    return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0);
  });
  const group = new Group();
  group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 64, 0.035, 8), dark));
  for (const side of [-1, 1]) {
    const angle = side < 0 ? Math.PI - start : start;
    const r = outline.radius(angle);
    const cup = new Group();
    const shell = new Mesh(new CylinderGeometry(0.17, 0.17, 0.1, 32), dark);
    const pad = new Mesh(new CylinderGeometry(0.15, 0.15, 0.06, 32), cushion);
    pad.position.y = -0.06;
    cup.add(shell, pad);
    cup.position.set(Math.cos(angle) * (r + lift * 0.6), Math.sin(angle) * r, 0);
    cup.rotation.z = side * (Math.PI / 2) - side * start;
    group.add(cup);
  }
  return group;
}

function sprout(surface: Surface, color?: string): Object3D {
  const green = material(color ?? '#4caf50', 0.6);
  const group = new Group();
  const stem = new Mesh(new CylinderGeometry(0.018, 0.024, 0.2, 10), green);
  stem.position.y = 0.1;
  group.add(stem);
  for (const side of [-1, 1]) {
    const leaf = new Mesh(new SphereGeometry(0.09, 20, 12), green);
    leaf.scale.set(1.3, 0.5, 0.7);
    leaf.position.set(side * 0.1, 0.22, 0);
    leaf.rotation.z = side * 0.45;
    group.add(leaf);
  }
  return onTop(group, surface, -0.03, 0.08);
}

function halo(surface: Surface, color?: string): Object3D {
  const ring = new Mesh(
    new TorusGeometry(0.3, 0.032, 12, 48),
    new MeshStandardMaterial({
      color: color ?? '#ffd84d',
      emissive: color ?? '#ffb800',
      emissiveIntensity: 0.6,
    }),
  );
  ring.rotation.x = Math.PI / 2 - 0.3;
  ring.position.set(0, surface.peak + surface.furLength + 0.2, 0.05);
  return ring;
}

/** Schleife oder Blume sitzt seitlich oben am Kopf. */
function sidePiece(object: Object3D, surface: Surface): Object3D {
  const { position, normal } = surface.onFur(around(0.95, 0.55), 0.02);
  placeFacing(object, position, normal);
  object.rotateZ(-0.4);
  return object;
}

function bow(surface: Surface, color?: string): Object3D {
  const ribbon = fabric(color ?? '#ff5d8f');
  const group = new Group();
  for (const side of [-1, 1]) {
    const loop = new Mesh(new SphereGeometry(0.11, 20, 14), ribbon);
    loop.scale.set(1.35, 0.85, 0.45);
    loop.position.x = side * 0.11;
    loop.rotation.z = side * 0.25;
    group.add(loop);
  }
  const knot = new Mesh(new SphereGeometry(0.05, 14, 10), ribbon);
  knot.position.z = 0.03;
  group.add(knot);
  return sidePiece(group, surface);
}

function flower(surface: Surface, color?: string): Object3D {
  const petal = material(color ?? '#fff7f0', 0.6);
  const group = new Group();
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf = new Mesh(new SphereGeometry(0.1, 16, 10), petal);
    leaf.scale.set(1.5, 0.8, 0.35);
    leaf.position.set(Math.cos(angle) * 0.12, Math.sin(angle) * 0.12, 0);
    leaf.rotation.z = angle;
    group.add(leaf);
  }
  const center = new Mesh(new SphereGeometry(0.075, 14, 10), material('#ffc83d', 0.5));
  center.position.z = 0.03;
  group.add(center);
  return sidePiece(group, surface);
}

/** Höhe des Halses: unter dem Gesicht, aber über der Unterkante. */
function neckHeight(surface: Surface): number {
  return Math.max(surface.face.y - 0.46, surface.bottom * 0.62);
}

function scarf(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const y = neckHeight(surface);
  const { width, depth } = surface.girth(y, 0.1);
  const fur = surface.furLength * 0.3;
  const group = new Group();
  const wrap = new Mesh(new TorusGeometry(1, 0.1, 16, 64), trim);
  wrap.rotation.x = Math.PI / 2;
  wrap.scale.set(width + fur, depth + fur, 1.3);
  wrap.position.y = y;
  const tail = new Mesh(new CylinderGeometry(0.1, 0.11, 0.38, 16), trim);
  tail.scale.z = 0.45;
  const { position, normal } = surface.onFace(width * 0.45, y - 0.17, 0.06);
  placeFacing(tail, position, normal);
  tail.rotation.z = 0.2;
  group.add(wrap, tail);
  return group;
}

function bowtie(surface: Surface, color?: string): Object3D {
  const cloth = material(color ?? '#d23a5e', 0.6);
  const group = new Group();
  for (const side of [-1, 1]) {
    const wing = new Mesh(new ConeGeometry(0.09, 0.18, 16), cloth);
    wing.rotation.z = (side * Math.PI) / 2;
    wing.position.x = side * 0.09;
    wing.scale.z = 0.5;
    group.add(wing);
  }
  group.add(new Mesh(new SphereGeometry(0.045, 12, 10), cloth));
  const { position, normal } = surface.onFace(0, neckHeight(surface), 0.02);
  return placeFacing(group, position, normal);
}

function blush(surface: Surface, color?: string): Object3D {
  const group = new Group();
  const pink = new MeshBasicMaterial({
    color: color ?? '#ff6f91',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const { y, spread } = surface.face;
  for (const side of [-1, 1]) {
    const cheek = new Mesh(new CircleGeometry(0.075, 24), pink);
    cheek.scale.set(1.35, 0.8, 1);
    const { position, normal } = surface.onFace(side * (spread + 0.1), y - 0.12, 0.005);
    group.add(placeFacing(cheek, position, normal));
  }
  return group;
}

function freckles(surface: Surface, color?: string): Object3D {
  const group = new Group();
  const brown = new MeshBasicMaterial({
    color: color ?? '#7a4a32',
    transparent: true,
    opacity: 0.7,
  });
  const { y, spread } = surface.face;
  for (const side of [-1, 1]) {
    for (const [dx, dy] of [
      [0.06, -0.1],
      [0.12, -0.12],
      [0.09, -0.16],
    ] as const) {
      const spot = new Mesh(new CircleGeometry(0.014, 12), brown);
      const { position, normal } = surface.onFace(side * (spread + dx), y + dy, 0.005);
      group.add(placeFacing(spot, position, normal));
    }
  }
  return group;
}

export function createAccessory(
  kind: Accessory,
  surface: Surface,
  materials: AccessoryMaterials,
): Object3D {
  switch (kind) {
    case 'beanie':
      return beanie(surface, materials);
    case 'beret':
      return beret(surface, materials);
    case 'crown':
      return crown(surface, materials.color);
    case 'partyhat':
      return partyhat(surface, materials);
    case 'headphones':
      return headphones(surface, materials.color);
    case 'sprout':
      return sprout(surface, materials.color);
    case 'halo':
      return halo(surface, materials.color);
    case 'bow':
      return bow(surface, materials.color);
    case 'flower':
      return flower(surface, materials.color);
    case 'scarf':
      return scarf(surface, materials);
    case 'bowtie':
      return bowtie(surface, materials.color);
    case 'blush':
      return blush(surface, materials.color);
    case 'freckles':
      return freckles(surface, materials.color);
  }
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

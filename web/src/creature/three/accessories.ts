import type { Accessory } from '@jarvos/schema';
import {
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  LatheGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  RedFormat,
  RepeatWrapping,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { material } from '@/creature/three/parts';
import { placeFacing, placeUpright, type Surface } from '@/creature/three/surface';

const TAU = Math.PI * 2;

/** Ein kachelbares Höhenbild aus `height(u, v)` (0…1); die Stofffarbe bleibt dabei erhalten. */
function reliefMaterial(
  color: string,
  height: (u: number, v: number) => number,
  { repeat, depth }: { repeat: [number, number]; depth: number },
): MeshStandardMaterial {
  const size = 128;
  const pixels = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      pixels[y * size + x] = Math.round(255 * height(x / size, y / size));
  const relief = new DataTexture(pixels, size, size, RedFormat);
  relief.wrapS = relief.wrapT = RepeatWrapping;
  relief.repeat.set(...repeat);
  relief.generateMipmaps = true;
  relief.magFilter = LinearFilter;
  relief.minFilter = LinearMipmapLinearFilter;
  relief.needsUpdate = true;
  return new MeshStandardMaterial({ color, bumpMap: relief, bumpScale: depth, roughness: 0.91 });
}

/** Gewebter Stoff aus gekreuzten Fäden. */
export function fabric(color: string): MeshStandardMaterial {
  return reliefMaterial(
    color,
    (u, v) =>
      0.5 + 0.25 * Math.cos(u * 8 * TAU) * Math.cos(v * 8 * TAU) + 0.1 * Math.cos(u * 16 * TAU),
    { repeat: [6, 3], depth: 0.6 },
  );
}

/** Gestrickte Wolle: Spalten aus V-förmigen Maschen. */
export function wool(color: string): MeshStandardMaterial {
  return reliefMaterial(
    color,
    (u, v) => {
      const across = Math.abs(((u * 4) % 1) - 0.5) * 2;
      const stitch = 0.5 + 0.5 * Math.cos((v * 4 - across * 0.5) * TAU);
      return stitch * 0.65 * (1 - across ** 6) + 0.3 * (1 - across ** 2);
    },
    { repeat: [10, 5], depth: 2.2 },
  );
}

export interface AccessoryMaterials {
  color: string | undefined;
  /** Glatter Stoff und Wolle in der Gegenfarbe des Wesens (Hüte, Schal). */
  trim: MeshStandardMaterial;
  wool: MeshStandardMaterial;
}

/** Verschiebt jeden Punkt einer Form. */
function reshape<T extends BufferGeometry>(geometry: T, move: (point: Vector3) => void): T {
  const position = geometry.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    move(point.fromBufferAttribute(position, i));
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Ein runder Körper aus einem Profil von unten nach oben: [Radius, Höhe]. */
function turned(profile: [number, number][], mat: Material): Mesh {
  const curve = new CatmullRomCurve3(profile.map(([r, y]) => new Vector3(r, y, 0)));
  const points = curve.getPoints(48).map((p) => new Vector2(Math.max(p.x, 0), p.y));
  return new Mesh(new LatheGeometry(points, 72), mat);
}

/** Eine Bommel aus kurzen Fäden, die nach allen Seiten stehen. */
function pompom(radius: number, color: string): Mesh {
  const threads = reshape(new SphereGeometry(radius, 48, 32), (p) => {
    const noise = Math.sin(p.x * 190) * Math.sin(p.y * 170 + 1) * Math.sin(p.z * 180 + 2);
    p.multiplyScalar(1 + noise * 0.16);
  });
  return new Mesh(threads, material(color, 1));
}

/** Ein flaches Band mit abgerundeten Kanten entlang von Punkten; `normals` zeigen nach vorn. */
function ribbon(
  points: Vector3[],
  normals: Vector3[],
  width: (t: number) => number,
  thickness: number,
  mat: Material,
): Mesh {
  const steps = 32;
  const middle = new CatmullRomCurve3(points);
  const facing = new CatmullRomCurve3(normals);
  // Eine Röhre liefert Flächen und Texturkoordinaten; ihre Ringe werden zum Band flach gedrückt.
  const sides = 16;
  const geometry = new TubeGeometry(middle, steps, 1, sides);
  const position = geometry.getAttribute('position');
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const center = middle.getPointAt(t);
    const front = facing.getPoint(t).normalize();
    const side = middle.getTangentAt(t).cross(front).normalize();
    for (let k = 0; k <= sides; k++) {
      const angle = (k / sides) * TAU;
      const c = Math.cos(angle);
      const point = center
        .clone()
        .addScaledVector(side, Math.sign(c) * Math.abs(c) ** 0.4 * width(t))
        .addScaledVector(front, Math.sin(angle) * thickness);
      position.setXYZ(i * (sides + 1) + k, point.x, point.y, point.z);
    }
  }
  geometry.computeVertexNormals();
  return new Mesh(geometry, mat);
}

/** Richtung in der Körperebene (`angle` wie beim Umriss) mit etwas Neigung nach vorn. */
function around(angle: number, forward: number): Vector3 {
  return new Vector3(Math.cos(angle), Math.sin(angle), forward).normalize();
}

/** Setzt etwas auf den Scheitel: oben, leicht nach vorn, zwischen eventuellen Ohren. */
function onTop(object: Object3D, surface: Surface, lift = 0, tilt = 0): Object3D {
  const { position, normal } = surface.onFur(around(Math.PI / 2, 0.18), lift);
  placeUpright(object, position, normal);
  object.rotateZ(tilt);
  return object;
}

// ---------- Auf dem Kopf ----------

function beanie(surface: Surface, { wool: yarn }: AccessoryMaterials): Object3D {
  const group = new Group();
  // Rippen laufen vom Bund zur Spitze zusammen
  const ribbed = (mesh: Mesh, ribs: number, depth: number) => {
    reshape(mesh.geometry, (p) => {
      const swell = 1 + depth * Math.cos(Math.atan2(p.z, p.x) * ribs);
      p.x *= swell;
      p.z *= swell;
    });
    return mesh;
  };
  const cap = ribbed(
    turned(
      [
        [0.44, 0],
        [0.45, 0.12],
        [0.4, 0.28],
        [0.27, 0.42],
        [0.1, 0.49],
        [0, 0.5],
      ],
      yarn,
    ),
    18,
    0.022,
  );
  const cuff = ribbed(
    turned(
      [
        [0.42, -0.06],
        [0.48, -0.05],
        [0.5, 0.02],
        [0.495, 0.1],
        [0.46, 0.14],
        [0.42, 0.13],
      ],
      yarn,
    ),
    36,
    0.014,
  );
  const top = pompom(0.13, '#fff6ec');
  top.position.y = 0.57;
  group.add(cap, cuff, top);
  return onTop(group, surface, -0.13, -0.12);
}

function beret(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const group = new Group();
  // Weicher Teller, der auf einer Seite überhängt
  const felt = turned(
    [
      [0.33, 0],
      [0.45, 0.03],
      [0.55, 0.1],
      [0.52, 0.18],
      [0.36, 0.24],
      [0.12, 0.26],
      [0, 0.25],
    ],
    trim,
  );
  reshape(felt.geometry, (p) => {
    const reach = Math.max(0, p.x + 0.1);
    const fold = Math.cos(Math.atan2(p.z, p.x) * 5) * 0.012 * Math.hypot(p.x, p.z);
    p.y += fold - reach ** 2 * 0.42;
    p.x += reach * 0.12;
  });
  const band = new Mesh(new TorusGeometry(0.34, 0.035, 12, 64), trim);
  band.rotation.x = Math.PI / 2;
  const stem = new Mesh(new CylinderGeometry(0.012, 0.022, 0.07, 10), trim);
  stem.position.y = 0.28;
  stem.rotation.z = -0.3;
  group.add(felt, band, stem);
  return onTop(group, surface, -0.05, -0.2);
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
  const height = 0.56;
  const radius = 0.24;
  const cone = new Mesh(new ConeGeometry(radius, height, 48), trim);
  cone.position.y = height / 2;
  const cream = material('#fff6ec', 0.7);
  const turns = 3;
  const helix = Array.from({ length: 90 }, (_, i) => {
    const t = i / 89;
    const angle = t * turns * TAU;
    const r = radius * (1 - t * 0.94) + 0.004;
    return new Vector3(Math.cos(angle) * r, t * 0.94 * height, Math.sin(angle) * r);
  });
  const stripe = new Mesh(new TubeGeometry(new CatmullRomCurve3(helix), 180, 0.016, 8), cream);
  // Gekräuselter Rand
  const frill = new Mesh(new TorusGeometry(radius, 0.035, 10, 120), cream);
  reshape(frill.geometry, (p) => {
    p.z += Math.cos(Math.atan2(p.y, p.x) * 20) * 0.018;
  });
  frill.rotation.x = Math.PI / 2;
  const top = pompom(0.085, '#ffc83d');
  top.position.y = height + 0.03;
  group.add(cone, stripe, frill, top);
  return onTop(group, surface, -0.04, -0.22);
}

function headphones(surface: Surface, color?: string): Object3D {
  const shell = new MeshPhysicalMaterial({
    color: color ?? '#34343e',
    roughness: 0.32,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
  });
  const metal = material('#c9ccd6', 0.28, 0.6);
  const cushion = material('#4b4b57', 0.85);
  const { outline } = surface;
  const lift = surface.furLength * 0.85;
  const start = 0.16;
  // Bügel über den geglätteten Umriss, damit er nicht jeder Ohrenbeuge folgt
  const smoothed = (angle: number) => {
    let sum = 0;
    for (let i = -6; i <= 6; i++) sum += outline.radius(angle + i * 0.06);
    return Math.min(sum / 13, outline.radius(Math.PI / 2) + 0.12);
  };
  const arc = (from: number, to: number, gap: number) =>
    Array.from({ length: 25 }, (_, i) => {
      const angle = from + (i / 24) * (to - from);
      const r = smoothed(angle) + lift + gap;
      return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0);
    });
  const outward = (points: Vector3[]) => points.map((p) => p.clone().normalize());
  const strap = arc(start, Math.PI - start, 0.09);
  const padding = arc(0.95, Math.PI - 0.95, 0.045);
  const group = new Group();
  group.add(
    ribbon(strap, outward(strap), () => 0.055, 0.022, shell),
    ribbon(
      padding,
      outward(padding),
      (t) => 0.075 * Math.min(1, Math.sin(t * Math.PI) * 4),
      0.035,
      cushion,
    ),
  );
  for (const side of [-1, 1]) {
    // Die Muschel zeigt nach außen (+z), leicht nach vorn gedreht, damit man sie sieht
    const cup = new Group();
    const pad = new Mesh(new TorusGeometry(0.18, 0.075, 16, 48), cushion);
    const cover = turned(
      [
        [0.245, 0],
        [0.25, 0.06],
        [0.21, 0.115],
        [0.1, 0.135],
        [0, 0.135],
      ],
      shell,
    );
    cover.rotation.x = Math.PI / 2;
    cover.position.z = 0.03;
    const ring = new Mesh(new TorusGeometry(0.13, 0.012, 10, 48), metal);
    ring.position.z = 0.16;
    cup.add(pad, cover, ring);
    const edge = outline.radius(side < 0 ? Math.PI - start : start);
    const position = new Vector3(side * (edge + lift - 0.02), Math.sin(start) * edge - 0.06, 0.06);
    group.add(placeFacing(cup, position, new Vector3(side, 0, 0.5).normalize()));
  }
  return group;
}

/** Ein Blatt entlang +x, zur Spitze hin schmal und in der Mitte gefaltet. */
function leaf(length: number, width: number, mat: Material): Mesh {
  const geometry = reshape(new SphereGeometry(1, 32, 20), (p) => {
    const t = (p.x + 1) / 2;
    const outline = Math.sin(Math.PI * t ** 0.75) ** 0.8;
    const spread = Math.sqrt(Math.max(1 - p.x ** 2, 1e-4));
    const across = (p.z / spread) * outline;
    p.set(
      t * length,
      (p.y / spread) * outline * 0.014 +
        Math.abs(across) * width * 0.35 +
        Math.sin(t * 2.6) * length * 0.16,
      across * width,
    );
  });
  return new Mesh(geometry, mat);
}

function sprout(surface: Surface, color?: string): Object3D {
  const green = material(color ?? '#5dbb4e', 0.5);
  const group = new Group();
  const bend = new CatmullRomCurve3([
    new Vector3(0, -0.04, 0),
    new Vector3(0.025, 0.1, 0),
    new Vector3(0, 0.22, 0),
  ]);
  group.add(new Mesh(new TubeGeometry(bend, 20, 0.02, 10), green));
  for (const side of [-1, 1]) {
    const blade = leaf(side < 0 ? 0.24 : 0.3, 0.1, green);
    blade.position.set(0, 0.2, 0);
    blade.rotation.set(0.5, side < 0 ? Math.PI : 0, 0);
    blade.rotateZ(0.35);
    group.add(blade);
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

/** Schleife oder Blume sitzt seitlich oben am Kopf, der Kamera zugewandt. */
function sidePiece(object: Object3D, surface: Surface): Object3D {
  const { position, normal } = surface.onFur(around(0.95, 0.75), 0.05);
  placeFacing(object, position, normal.add(new Vector3(0, 0, 0.7)).normalize());
  object.rotateZ(-0.45);
  return object;
}

/** Eine gebundene Schleife: zwei bauschige Schlaufen mit Falten, die im Knoten zusammenlaufen. */
function knotted(length: number, height: number, cloth: Material): Group {
  const group = new Group();
  for (const side of [-1, 1]) {
    const loop = reshape(new SphereGeometry(1, 40, 28), (p) => {
      const t = (p.x + 1) / 2;
      const flare = 0.3 + 0.7 * Math.sin(Math.min(t * 1.25, 1) * (Math.PI / 2));
      const pleat = 1 + 0.16 * Math.cos(p.y * 9) * (1 - t);
      p.set(t * length, p.y * height * flare, p.z * height * 0.42 * flare * pleat);
    });
    const wing = new Mesh(loop, cloth);
    wing.rotation.z = side < 0 ? Math.PI + 0.12 : -0.12;
    group.add(wing);
  }
  const knot = new Mesh(new SphereGeometry(1, 24, 18), cloth);
  knot.scale.set(height * 0.36, height * 0.46, height * 0.4);
  knot.position.z = height * 0.12;
  group.add(knot);
  return group;
}

function bow(surface: Surface, color?: string): Object3D {
  const cloth = fabric(color ?? '#ff5d8f');
  const group = knotted(0.27, 0.15, cloth);
  const front = new Vector3(0, 0, 1);
  for (const side of [-1, 1]) {
    const tail = [
      new Vector3(0, -0.02, -0.02),
      new Vector3(side * 0.07, -0.13, 0.02),
      new Vector3(side * 0.12, -0.26, -0.02),
    ];
    group.add(ribbon(tail, [front, front, front], (t) => 0.025 + t * 0.04, 0.012, cloth));
  }
  return sidePiece(group, surface);
}

function flower(surface: Surface, color?: string): Object3D {
  const petal = material(color ?? '#fff7f0', 0.6);
  const group = new Group();
  // Zwei Kränze aus Blütenblättern, die sich nach vorn öffnen
  for (const [count, length, tilt, z] of [
    [8, 0.27, 0.12, 0],
    [7, 0.19, 0.42, 0.02],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const mount = new Group();
      const blade = leaf(length, 0.1, petal);
      blade.rotation.x = Math.PI / 2;
      mount.position.z = z;
      mount.rotation.set(0, -tilt, 0);
      const turn = new Group();
      turn.rotation.z = ((i + (count === 7 ? 0.5 : 0)) / count) * TAU;
      mount.add(blade);
      turn.add(mount);
      group.add(turn);
    }
  }
  const center = pompom(0.08, '#ffc83d');
  center.scale.z = 0.6;
  center.position.z = 0.05;
  group.add(center);
  return sidePiece(group, surface);
}

// ---------- Am Hals ----------

/** Höhe des Halses: unter dem Gesicht, aber über der Unterkante. */
function neckHeight(surface: Surface): number {
  return Math.max(surface.face.y - 0.46, surface.bottom * 0.62);
}

function scarf(surface: Surface, { wool: yarn }: AccessoryMaterials): Object3D {
  const y = neckHeight(surface);
  const { width, depth } = surface.girth(y, 0.1);
  const lift = surface.furLength * 0.35;
  const group = new Group();
  // Zwei lose übereinanderliegende Lagen, vorn etwas durchhängend
  for (const [height, tilt, grow] of [
    [0.05, 0.05, 0],
    [-0.07, -0.05, 0.035],
  ] as const) {
    const layer = reshape(new TorusGeometry(1, 0.1, 20, 96), (p) => {
      const angle = Math.atan2(p.y, p.x);
      const fold = 1 + 0.012 * Math.cos(angle * 9 + height * 40);
      p.set(
        p.x * (width + lift + grow) * fold,
        height + p.z * 1.05 + Math.cos(angle) * tilt + Math.sin(angle) * 0.05,
        -p.y * (depth + lift + grow) * fold,
      );
    });
    const wrap = new Mesh(layer, yarn);
    wrap.position.y = y;
    group.add(wrap);
  }
  // Knoten und zwei Enden mit Fransen, die der Rundung des Körpers folgen
  const at = width * 0.42;
  const knotSpot = surface.onFace(at, y - 0.02, 0.13);
  const knot = new Mesh(new SphereGeometry(0.13, 28, 20), yarn);
  knot.scale.set(1, 0.95, 0.7);
  group.add(placeFacing(knot, knotSpot.position, knotSpot.normal));
  for (const [slant, length] of [
    [0.1, 0.36],
    [-0.12, 0.27],
  ] as const) {
    const spots = [0, 0.35, 0.7, 1].map((t) => {
      const floor = surface.bottom + 0.12;
      return surface.onFace(at + slant * t, Math.max(y - 0.04 - length * t, floor), 0.1);
    });
    const points = spots.map(({ position }) => position);
    const normals = spots.map(({ normal }) => normal);
    group.add(ribbon(points, normals, (t) => 0.06 + t * 0.03, 0.03, yarn));
    const [before, end] = points.slice(-2) as [Vector3, Vector3];
    const down = end.clone().sub(before).normalize();
    const side = down
      .clone()
      .cross(normals.at(-1) ?? down)
      .normalize();
    for (let i = -2; i <= 2; i++) {
      const from = end.clone().addScaledVector(side, i * 0.036);
      const to = from
        .clone()
        .addScaledVector(down, 0.075)
        .addScaledVector(side, i * 0.006);
      group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3([from, to]), 4, 0.013, 8), yarn));
    }
  }
  return group;
}

function bowtie(surface: Surface, color?: string): Object3D {
  const group = knotted(0.21, 0.115, fabric(color ?? '#d23a5e'));
  const { position, normal } = surface.onFace(0, neckHeight(surface), 0.05);
  return placeFacing(group, position, normal);
}

// ---------- Im Gesicht ----------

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

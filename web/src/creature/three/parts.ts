import type {
  Accessory,
  CreatureEars,
  CreatureEyes,
  CreatureGlasses,
  CreatureTexture,
} from '@jarvos/schema';
import {
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { createFur, type Fur } from './fur.js';
import { textures, type Surface } from './surface.js';

/** Richtung aus Gier und Nick (Bogenmaß). */
export function direction(yaw: number, pitch: number): Vector3 {
  return new Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  );
}

/** Richtet ein Teil so aus, dass seine Vorderseite (+z) vom Körper weg zeigt. */
function faceOutward(object: Object3D): void {
  object.lookAt(object.position.clone().multiplyScalar(2));
}

/** Teile mit Fell bestehen aus der Haut und den Schalen darüber. */
export function furMeshes(fur: Fur): Mesh[] {
  return [new Mesh(fur.skinGeometry, fur.skin), new Mesh(fur.shellGeometry, fur.shells)];
}

// ---------- Ohren ----------

interface EarDesign {
  profile: [number, number][];
  /** Ansatz am Kopf (Gier-Betrag, Nick) */
  yaw: number;
  pitch: number;
  /** Neigung nach außen (Betrag) */
  tilt: number;
  depth: number;
}

const earDesigns: Record<Exclude<CreatureEars, 'none'>, EarDesign> = {
  pointed: {
    profile: [
      [0, 0],
      [0.24, 0.06],
      [0.27, 0.25],
      [0.2, 0.48],
      [0.08, 0.66],
      [0, 0.72],
    ],
    yaw: 0.55,
    pitch: 1.02,
    tilt: 0.32,
    depth: 0.42,
  },
  round: {
    profile: [
      [0, 0],
      [0.2, 0.02],
      [0.27, 0.12],
      [0.26, 0.24],
      [0.17, 0.33],
      [0, 0.36],
    ],
    yaw: 0.62,
    pitch: 0.92,
    tilt: 0.5,
    depth: 0.5,
  },
  long: {
    profile: [
      [0, 0],
      [0.14, 0.05],
      [0.18, 0.3],
      [0.17, 0.6],
      [0.12, 0.82],
      [0.05, 0.92],
      [0, 0.94],
    ],
    yaw: 0.36,
    pitch: 1.12,
    tilt: 0.2,
    depth: 0.4,
  },
};

export interface Ears {
  left: Group;
  right: Group;
  /** Grundneigung nach außen; die Animation wackelt um diesen Wert. */
  tilt: number;
  fur: Fur | null;
  inner: MeshStandardMaterial;
}

export function createEars(kind: CreatureEars, texture: CreatureTexture, surface: Surface): Ears {
  const inner = new MeshStandardMaterial({ color: '#ffc7d3', roughness: 0.85 });
  const left = new Group();
  const right = new Group();
  if (kind === 'none') return { left, right, tilt: 0, fur: null, inner };

  const design = earDesigns[kind];
  const profile = design.profile.map(([x, y]) => new Vector2(x, y));
  const geometry = new LatheGeometry(profile, 32);
  geometry.scale(1, 1, design.depth);
  geometry.computeVertexNormals();
  const { length, density } = textures[texture];
  const fur = createFur(geometry, { length: length * 0.55, density: density * 1.3 });
  const innerGeometry = new LatheGeometry(
    profile.map((p) => new Vector2(p.x * 0.62, p.y * 0.82 + 0.06)),
    24,
  );
  innerGeometry.scale(1, 1, 0.12);

  for (const [ear, side] of [
    [left, -1],
    [right, 1],
  ] as const) {
    const innerMesh = new Mesh(innerGeometry, inner);
    innerMesh.position.set(0, 0, design.depth * 0.19 + length * 0.2);
    ear.add(...furMeshes(fur), innerMesh);
    ear.position.copy(surface.onFace(side * design.yaw, design.pitch, -0.12));
    ear.rotation.set(-0.12, side * -0.18, side * -design.tilt);
  }
  return { left, right, tilt: design.tilt, fur, inner };
}

// ---------- Augen ----------

export interface Eyes {
  eyes: Group[];
  /** Farbige Iris der funkelnden Augen, sonst `null`. */
  iris: MeshStandardMaterial | null;
}

export function createEyes(kind: CreatureEyes, surface: Surface): Eyes {
  const dark = new MeshPhysicalMaterial({
    color: kind === 'sparkle' ? '#1d1530' : '#160f0c',
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const shine = new MeshBasicMaterial({ color: '#ffffff' });
  const iris =
    kind === 'sparkle' ? new MeshStandardMaterial({ color: '#4fb3a9', roughness: 0.3 }) : null;
  const pupil = new MeshBasicMaterial({ color: '#0b0710' });

  const dot = (radius: number, x: number, y: number, z: number) => {
    const mesh = new Mesh(new SphereGeometry(radius, 14, 10), shine);
    mesh.position.set(x, y, z);
    return mesh;
  };

  const eyes = [-1, 1].map((side) => {
    const eye = new Group();
    eye.position.copy(surface.onFace(side * 0.36, 0.05, -0.02));
    faceOutward(eye);
    if (kind === 'buttons') {
      const ball = new Mesh(new SphereGeometry(0.085, 24, 18), dark);
      ball.scale.set(1, 1.1, 0.6);
      eye.add(ball, dot(0.025, 0.025, 0.035, 0.05));
    } else if (kind === 'sparkle' && iris) {
      const ball = new Mesh(new SphereGeometry(0.17, 32, 24), dark);
      ball.scale.set(1, 1.2, 0.5);
      const ring = new Mesh(new CircleGeometry(0.115, 32), iris);
      ring.scale.set(1, 1.2, 1);
      ring.position.z = 0.087;
      const center = new Mesh(new CircleGeometry(0.06, 24), pupil);
      center.scale.set(1, 1.2, 1);
      center.position.z = 0.089;
      eye.add(
        ball,
        ring,
        center,
        dot(0.05, 0.05 * -side + 0.02, 0.08, 0.1),
        dot(0.026, -0.05, -0.07, 0.1),
        dot(0.016, 0.075, -0.03, 0.1),
      );
    } else {
      const ball = new Mesh(new SphereGeometry(0.15, 32, 24), dark);
      ball.scale.set(1, 1.2, 0.55);
      eye.add(ball, dot(0.045, 0.05 * -side + 0.03, 0.07, 0.07), dot(0.02, -0.04, -0.07, 0.075));
    }
    return eye;
  });
  return { eyes, iris };
}

// ---------- Brillen ----------

export function createGlasses(kind: CreatureGlasses, surface: Surface): Group | null {
  if (kind === 'none') return null;
  const group = new Group();
  const frame = new MeshStandardMaterial({
    color: kind === 'round' ? '#5a3826' : '#1d1a1f',
    roughness: 0.35,
    metalness: 0.2,
  });
  const lens =
    kind === 'sun'
      ? new MeshPhysicalMaterial({
          color: '#1b1b24',
          roughness: 0.1,
          clearcoat: 1,
          transparent: true,
          opacity: 0.9,
        })
      : new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.1 });
  const radius = 0.23;
  const lift = 0.1;
  for (const side of [-1, 1]) {
    const holder = new Group();
    holder.position.copy(surface.onFace(side * 0.36, 0.05, lift));
    faceOutward(holder);
    const ring =
      kind === 'square'
        ? new Mesh(new TorusGeometry(radius * 1.12, 0.026, 8, 4), frame)
        : new Mesh(new TorusGeometry(radius, 0.024, 10, 40), frame);
    if (kind === 'square') ring.rotation.z = Math.PI / 4;
    const glass = new Mesh(new CircleGeometry(radius, 32), lens);
    glass.position.z = -0.004;
    holder.add(ring, glass);
    group.add(holder);
    // Bügel zu den Seiten
    group.add(
      surface.stroke(
        [
          [side * 0.6, 0.08],
          [side * 0.8, 0.1],
          [side * 1.0, 0.1],
        ],
        0.02,
        frame,
        lift * 0.4,
      ),
    );
  }
  group.add(
    surface.stroke(
      [
        [-0.13, 0.1],
        [0, 0.14],
        [0.13, 0.1],
      ],
      0.02,
      frame,
      lift,
    ),
  );
  return group;
}

// ---------- Accessoires ----------

export interface AccessoryMaterials {
  /** Stoff in der Gegenfarbe des Wesens (Mütze, Schal). */
  trim: MeshStandardMaterial;
}

function material(color: string, roughness = 0.7, metalness = 0): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

/** Ein Teil, das außen auf dem Fell sitzt und vom Körper weg zeigt. */
function placeOnFur(object: Object3D, surface: Surface, yaw: number, pitch: number, lift = 0) {
  object.position.copy(surface.onFur(direction(yaw, pitch), lift));
  faceOutward(object);
  return object;
}

function beanie(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const group = new Group();
  const reach = 0.86;
  const cap = new Mesh(new SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, reach), trim);
  const brim = new Mesh(new TorusGeometry(Math.sin(reach), 0.085, 12, 56), trim);
  brim.rotation.x = Math.PI / 2;
  brim.position.y = Math.cos(reach);
  const pompom = new Mesh(new SphereGeometry(0.15, 20, 14), material('#fff6ec', 1));
  pompom.position.y = 1.04;
  group.add(cap, brim, pompom);
  // Etwas größer als das Fell, damit die Mütze darauf sitzt statt darin zu versinken
  const k = 1 - surface.bulge * Math.cos(reach) + surface.furLength * 1.1 + 0.03;
  group.scale.copy(surface.scale).multiplyScalar(k);
  group.scale.y *= 1.08;
  group.rotation.z = 0.12;
  return group;
}

function crown(surface: Surface): Object3D {
  const gold = material('#f2c230', 0.3, 0.55);
  const gem = material('#e0335d', 0.2);
  const group = new Group();
  const band = new Mesh(new CylinderGeometry(0.3, 0.34, 0.16, 28, 1, true), gold);
  band.material.side = DoubleSide;
  group.add(band);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spike = new Mesh(new ConeGeometry(0.075, 0.2, 12), gold);
    spike.position.set(Math.sin(angle) * 0.3, 0.17, Math.cos(angle) * 0.3);
    const tip = new Mesh(new SphereGeometry(0.035, 10, 8), gem);
    tip.position.set(Math.sin(angle) * 0.3, 0.29, Math.cos(angle) * 0.3);
    group.add(spike, tip);
  }
  group.position.set(0.1, surface.top + surface.furLength * 0.9 + 0.06, 0.02);
  group.rotation.set(0.1, 0, -0.18);
  group.scale.setScalar(1.3);
  return group;
}

function bow(surface: Surface): Object3D {
  const ribbon = material('#ff5d8f', 0.55);
  const group = new Group();
  for (const side of [-1, 1]) {
    const loop = new Mesh(new SphereGeometry(0.13, 20, 14), ribbon);
    loop.scale.set(1.35, 0.85, 0.45);
    loop.position.x = side * 0.13;
    loop.rotation.z = side * 0.25;
    group.add(loop);
  }
  const knot = new Mesh(new SphereGeometry(0.06, 14, 10), ribbon);
  knot.position.z = 0.03;
  group.add(knot);
  placeOnFur(group, surface, 0.6, 0.78, 0.02);
  group.rotateZ(-0.5);
  return group;
}

function flower(surface: Surface): Object3D {
  const petal = material('#fff7f0', 0.6);
  const group = new Group();
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf = new Mesh(new SphereGeometry(0.075, 16, 10), petal);
    leaf.scale.set(1.5, 0.8, 0.35);
    leaf.position.set(Math.cos(angle) * 0.09, Math.sin(angle) * 0.09, 0);
    leaf.rotation.z = angle;
    group.add(leaf);
  }
  const center = new Mesh(new SphereGeometry(0.055, 14, 10), material('#ffc83d', 0.5));
  center.position.z = 0.02;
  group.add(center);
  placeOnFur(group, surface, -0.62, 0.74, 0.02);
  group.scale.setScalar(1.5);
  return group;
}

function scarf(surface: Surface, { trim }: AccessoryMaterials): Object3D {
  const pitch = -0.42;
  // Der Schal liegt eng im Fell: Mitte knapp unter der Felloberfläche, dicker Wulst
  const r = surface.radius(direction(0, pitch)) + surface.furLength * 0.2 - 0.03;
  const group = new Group();
  const wrap = new Mesh(new TorusGeometry(1, 0.13, 16, 64), trim);
  wrap.rotation.x = Math.PI / 2;
  wrap.scale.set(surface.scale.x * Math.cos(pitch) * r, surface.scale.z * Math.cos(pitch) * r, 1.4);
  wrap.position.y = surface.scale.y * Math.sin(pitch) * r;
  const tail = new Mesh(new CylinderGeometry(0.12, 0.13, 0.46, 16), trim);
  tail.scale.z = 0.45;
  placeOnFur(tail, surface, 0.42, -0.68, 0.06);
  tail.rotation.set(0.25, 0, 0.18);
  group.add(wrap, tail);
  return group;
}

function bowtie(surface: Surface): Object3D {
  const cloth = material('#d23a5e', 0.6);
  const group = new Group();
  for (const side of [-1, 1]) {
    const wing = new Mesh(new ConeGeometry(0.1, 0.2, 16), cloth);
    wing.rotation.z = (side * Math.PI) / 2;
    wing.position.x = side * 0.1;
    wing.scale.z = 0.5;
    group.add(wing);
  }
  const knot = new Mesh(new SphereGeometry(0.05, 12, 10), cloth);
  group.add(knot);
  placeOnFur(group, surface, 0, -0.5, 0.02);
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
    case 'crown':
      return crown(surface);
    case 'bow':
      return bow(surface);
    case 'flower':
      return flower(surface);
    case 'scarf':
      return scarf(surface, materials);
    case 'bowtie':
      return bowtie(surface);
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
    m.dispose();
  }
}

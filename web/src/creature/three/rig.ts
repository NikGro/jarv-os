import {
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Object3D,
} from 'three';
import { createFur, type Fur } from './fur.js';
import { defaultLook, type RigLook } from './look.js';
import {
  createAccessory,
  createEars,
  createEyes,
  createGlasses,
  disposeTree,
  furMeshes,
} from './parts.js';
import { bulbTexture, letterTexture, shadowTexture, starTexture } from './sprites.js';
import { FACE_FUR, Surface, textures } from './surface.js';

/** Alle beweglichen Teile des Wesens. */
export interface Rig {
  root: Group;
  /** Haltung des ganzen Körpers (Neigen, Hüpfen); darin atmet `body`. */
  pose: Group;
  body: Group;
  earLeft: Group;
  earRight: Group;
  /** Grundneigung der Ohren nach außen. */
  earTilt: number;
  eyes: Group[];
  eyesClosed: Object3D;
  eyesHappy: Object3D;
  brows: Object3D;
  /** Konzentriert gesenkte Brauen beim Arbeiten. */
  focusBrows: Object3D;
  mouthSmile: Object3D;
  mouthFrown: Object3D;
  mouthOpen: Mesh;
  mouthLaugh: Object3D;
  mouthO: Object3D;
  thought: Mesh[];
  zz: Sprite[];
  sparkles: Sprite[];
  bulb: Sprite;
  question: Sprite;
  sweat: Object3D;
  shadow: Mesh;
  fur: Fur[];
  setColor(hex: string): void;
  setShells(count: number): void;
  dispose(): void;
}

/** Baut das Wesen nach seinem Aussehen: Körper und Ohren mit Fell, Gesicht, Zubehör, Begleitzeichen. */
export function createRig(look: RigLook = defaultLook): Rig {
  const surface = new Surface(look.shape, look.texture);
  const smooth = look.texture === 'smooth';
  const root = new Group();
  const pose = new Group();
  const body = new Group();
  root.add(pose);
  pose.add(body);

  // Körper
  const bodyGeometry = new SphereGeometry(1, 96, 72);
  const position = bodyGeometry.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    v.copy(surface.point(v));
    position.setXYZ(i, v.x, v.y, v.z);
  }
  bodyGeometry.computeVertexNormals();
  const front = new Vector3(0, 0.1, 1).normalize();
  const { length, density } = textures[look.texture];
  const bodyFur = createFur(bodyGeometry, {
    length,
    density,
    patchDir: new Vector3(0, -0.5, 0.86).normalize(),
    patchSize: 0.74,
    furScale: (x, y, z) => {
      const facing = new Vector3(x, y, z).normalize().dot(front);
      return 1 - (1 - FACE_FUR) * Math.min(Math.max((facing - 0.55) / 0.3, 0), 1);
    },
  });
  body.add(...furMeshes(bodyFur));

  // Ohren
  const ears = createEars(look.ears, look.texture, surface);
  body.add(ears.left, ears.right);

  // Füße
  const footGeometry = new SphereGeometry(0.26, 32, 20);
  footGeometry.scale(1.1, 0.55, 1.2);
  const footFur = createFur(footGeometry, { length: length * 0.4, density: density * 1.6 });
  for (const side of [-1, 1]) {
    const foot = new Group();
    foot.add(...furMeshes(footFur));
    foot.position.set(side * 0.42 * surface.scale.x, surface.bottom + 0.1, 0.32);
    body.add(foot);
  }

  // Augen und Brille
  const { eyes, iris } = createEyes(look.eyes, surface);
  body.add(...eyes);
  const glasses = createGlasses(look.glasses, surface);
  if (glasses) body.add(glasses);

  // Gesicht aus Strichen
  const ink = new MeshStandardMaterial({ color: '#1c1310', roughness: 0.6 });
  const group = (...children: Object3D[]) => {
    const g = new Group();
    g.add(...children);
    body.add(g);
    return g;
  };
  const pair = (points: (side: number) => [number, number][]) =>
    group(...[-1, 1].map((side) => surface.stroke(points(side), 0.042, ink)));
  const eyesClosed = pair((side) => [
    [side * 0.36 - 0.13, 0.02],
    [side * 0.36, -0.07],
    [side * 0.36 + 0.13, 0.02],
  ]);
  const eyesHappy = pair((side) => [
    [side * 0.36 - 0.13, 0.0],
    [side * 0.36, 0.14],
    [side * 0.36 + 0.13, 0.0],
  ]);
  const brows = pair((side) => [
    [side * 0.52, 0.22],
    [side * 0.4, 0.27],
    [side * 0.24, 0.31],
  ]);
  const focusBrows = pair((side) => [
    [side * 0.5, 0.27],
    [side * 0.38, 0.3],
    [side * 0.24, 0.27],
  ]);
  const mouthSmile = group(
    surface.stroke(
      [
        [-0.11, -0.19],
        [0, -0.28],
        [0.11, -0.19],
      ],
      0.042,
      ink,
    ),
  );
  const mouthFrown = group(
    surface.stroke(
      [
        [-0.08, -0.27],
        [0, -0.21],
        [0.08, -0.27],
      ],
      0.042,
      ink,
    ),
  );
  const onSurface = <T extends Object3D>(object: T, yaw: number, pitch: number, lift: number) => {
    object.position.copy(surface.onFace(yaw, pitch, lift));
    object.lookAt(object.position.clone().multiplyScalar(2));
    body.add(object);
    return object;
  };
  const mouthDark = new MeshStandardMaterial({ color: '#5a1d2a', roughness: 0.7 });
  const mouthOpen = onSurface(new Mesh(new CircleGeometry(0.075, 32), mouthDark), 0, -0.24, 0.01);
  mouthOpen.scale.set(1, 0.8, 1);
  const laugh = new Mesh(new CircleGeometry(0.11, 32, 0, Math.PI), mouthDark);
  laugh.rotation.z = Math.PI;
  const mouthLaugh = new Group();
  mouthLaugh.add(laugh);
  onSurface(mouthLaugh, 0, -0.19, 0.01);
  const mouthO = onSurface(
    new Mesh(new CircleGeometry(0.035, 24), new MeshBasicMaterial({ color: '#1c1310' })),
    0.05,
    -0.24,
    0.012,
  );

  // Wangen
  const cheekMaterial = new MeshBasicMaterial({
    color: '#ff6f91',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  for (const side of [-1, 1]) {
    const cheek = onSurface(
      new Mesh(new CircleGeometry(0.1, 24), cheekMaterial),
      side * 0.6,
      -0.14,
      0.015,
    );
    cheek.scale.set(1.3, 0.75, 1);
  }

  // Accessoires
  const trim = new MeshStandardMaterial({ color: '#4f7bd9', roughness: 0.95 });
  for (const item of look.accessories) body.add(createAccessory(item, surface, { trim }));

  // Begleitzeichen
  const top = surface.top;
  const bubbleMaterial = new MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.4,
    transparent: true,
    opacity: 0.85,
  });
  const thought = [0.07, 0.1, 0.13].map((r, i) => {
    const bubble = new Mesh(new SphereGeometry(r, 20, 14), bubbleMaterial);
    bubble.position.set(0.95 + i * 0.25, top + 0.11 + i * 0.3, 0.2);
    root.add(bubble);
    return bubble;
  });
  const zTexture = letterTexture('z');
  const zz = [0, 1].map((i) => {
    const sprite = new Sprite(
      new SpriteMaterial({ map: zTexture, color: '#7b8494', transparent: true, depthWrite: false }),
    );
    sprite.scale.setScalar(0.32 + i * 0.08);
    root.add(sprite);
    return sprite;
  });
  const star = starTexture();
  const sparkles = [
    [-1.2, 1.0, 0.4, 0.42],
    [1.15, 0.6, 0.4, 0.3],
    [-0.95, -0.2, 0.5, 0.24],
  ].map(([x, y, z, s]) => {
    const sprite = new Sprite(
      new SpriteMaterial({ map: star, color: '#ffc83d', transparent: true, depthWrite: false }),
    );
    sprite.position.set((x ?? 0) * Math.max(surface.scale.x, 1), y ?? 0, z ?? 0);
    sprite.scale.setScalar(s ?? 0.3);
    root.add(sprite);
    return sprite;
  });
  const bulb = new Sprite(
    new SpriteMaterial({ map: bulbTexture(), transparent: true, depthWrite: false }),
  );
  bulb.position.set(0.82, 1.35, 0.3);
  bulb.scale.setScalar(0.8);
  root.add(bulb);
  const question = new Sprite(
    new SpriteMaterial({
      map: letterTexture('?'),
      color: '#7b8494',
      transparent: true,
      depthWrite: false,
    }),
  );
  question.position.set(0.95, top + 0.31, 0.3);
  question.scale.setScalar(0.55);
  root.add(question);
  const drop = new Mesh(
    new SphereGeometry(0.09, 20, 16),
    new MeshPhysicalMaterial({
      color: '#8fd0ff',
      roughness: 0.05,
      transmission: 0.2,
      clearcoat: 1,
    }),
  );
  drop.scale.set(1, 1.35, 0.8);
  const sweat = new Group();
  sweat.add(drop);
  onSurface(sweat, 0.78, 0.38, 0.06);

  const shadow = new Mesh(
    new CircleGeometry(1, 48),
    new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = surface.bottom - 0.04;
  root.add(shadow);

  const fur = [bodyFur, footFur, ...(ears.fur ? [ears.fur] : [])];

  return {
    root,
    pose,
    body,
    earLeft: ears.left,
    earRight: ears.right,
    earTilt: ears.tilt,
    eyes,
    eyesClosed,
    eyesHappy,
    brows,
    focusBrows,
    mouthSmile,
    mouthFrown,
    mouthOpen,
    mouthLaugh,
    mouthO,
    thought,
    zz,
    sparkles,
    bulb,
    question,
    sweat,
    shadow,
    fur,
    setColor(hex) {
      const hsl = { h: 0, s: 0, l: 0 };
      new Color(hex).getHSL(hsl);
      for (const { uniforms: u } of fur) {
        // Glatt zeigt die Haut selbst, also in der Grundfarbe statt im dunkleren Fellansatz
        u.uRoot.value.setHSL(hsl.h, Math.min(hsl.s * 1.05, 1), hsl.l * (smooth ? 1 : 0.72));
        u.uTip.value.setHSL(hsl.h, hsl.s, Math.min(hsl.l * 1.12, 0.85));
        u.uPatch.value.setHSL(hsl.h, Math.min(hsl.s * 0.95, 1), Math.min(hsl.l * 0.25 + 0.7, 0.92));
      }
      ears.inner.color.set('#ffc4d0').lerp(new Color().setHSL(hsl.h, 0.6, 0.8), 0.3);
      // Iris und Stoffe in der Gegenfarbe, damit sie sich vom Fell abheben
      const opposite = (hsl.h + 0.5) % 1;
      iris?.color.setHSL(opposite, 0.6, 0.5);
      trim.color.setHSL(opposite, 0.55, 0.55);
    },
    setShells(count) {
      for (const { shellGeometry, uniforms } of fur) {
        shellGeometry.instanceCount = smooth ? 0 : count;
        uniforms.uLayers.value = count;
      }
    },
    dispose() {
      disposeTree(root);
    },
  };
}

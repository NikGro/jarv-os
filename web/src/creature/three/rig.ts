import {
  CanvasTexture,
  CircleGeometry,
  Color,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TubeGeometry,
  Vector2,
  Vector3,
  type Object3D,
} from 'three';
import { createFur, type Fur } from './fur.js';

/** Form des Körpers: eine weiche Birne, unten etwas breiter. */
function bodyRadius(direction: Vector3): number {
  return 1 + 0.07 * -direction.y + 0.03 * direction.z;
}

const BODY_SCALE = new Vector3(1.04, 0.94, 0.96);
const FACE_FUR = 0.22;
const FUR_LENGTH = 0.13;

/** Punkt auf der Oberfläche in Blickrichtung (Gier, Nick in Bogenmaß), knapp über dem Gesichtsfell. */
function onFace(yaw: number, pitch: number, lift = 0): Vector3 {
  const direction = new Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  );
  const r = bodyRadius(direction) + FUR_LENGTH * FACE_FUR * 1.15 + lift;
  return direction.multiplyScalar(r).multiply(BODY_SCALE);
}

/** Ein Strich (Mund, Brauen, geschlossene Augen) als Röhre auf der Gesichtsoberfläche. */
function stroke(points: [number, number][], radius: number, material: MeshStandardMaterial): Mesh {
  const [a, b, c] = points.map(([yaw, pitch]) => onFace(yaw, pitch, 0.03)) as [
    Vector3,
    Vector3,
    Vector3,
  ];
  const mesh = new Mesh(
    new TubeGeometry(new QuadraticBezierCurve3(a, b, c), 16, radius, 6),
    material,
  );
  return mesh;
}

function spriteTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, 128);
  return new CanvasTexture(canvas);
}

function shadowTexture() {
  return spriteTexture((ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}

function letterTexture(letter: string) {
  return spriteTexture((ctx, size) => {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${String(size * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, size / 2, size / 2);
  });
}

function starTexture() {
  return spriteTexture((ctx, size) => {
    const c = size / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? c * 0.95 : c * 0.22;
      const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(c + Math.cos(angle) * r, c + Math.sin(angle) * r);
    }
    ctx.fill();
  });
}

function bulbTexture() {
  return spriteTexture((ctx, size) => {
    const c = size / 2;
    const glow = ctx.createRadialGradient(c, c * 0.85, 0, c, c * 0.85, c);
    glow.addColorStop(0, 'rgba(255,214,90,0.75)');
    glow.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    // Glaskolben
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(c, c * 0.78, c * 0.44, Math.PI * 0.78, Math.PI * 2.22);
    ctx.lineTo(c + c * 0.17, c * 1.4);
    ctx.lineTo(c - c * 0.17, c * 1.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6cf';
    ctx.beginPath();
    ctx.arc(c - c * 0.16, c * 0.64, c * 0.12, 0, Math.PI * 2);
    ctx.fill();
    // Fassung
    ctx.fillStyle = '#8a7f73';
    ctx.fillRect(c - c * 0.19, c * 1.44, c * 0.38, c * 0.12);
    ctx.fillRect(c - c * 0.14, c * 1.6, c * 0.28, c * 0.1);
  });
}

/** Alle beweglichen Teile des Wesens. */
export interface Rig {
  root: Group;
  /** Haltung des ganzen Körpers (Neigen, Hüpfen); darin atmet `body`. */
  pose: Group;
  body: Group;
  earLeft: Group;
  earRight: Group;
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
}

/** Baut das Wesen aus Grundformen: Körper und Ohren mit Fell, Gesicht, Begleitzeichen. */
export function createRig(): Rig {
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
    const direction = v.clone().normalize();
    v.copy(direction).multiplyScalar(bodyRadius(direction)).multiply(BODY_SCALE);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  bodyGeometry.computeVertexNormals();
  const front = new Vector3(0, 0.1, 1).normalize();
  const bodyFur = createFur(bodyGeometry, {
    length: FUR_LENGTH,
    density: 30,
    patchDir: new Vector3(0, -0.5, 0.86).normalize(),
    patchSize: 0.74,
    furScale: (x, y, z) => {
      const facing = new Vector3(x, y, z).normalize().dot(front);
      return 1 - (1 - FACE_FUR) * Math.min(Math.max((facing - 0.55) / 0.3, 0), 1);
    },
  });
  const furMeshes = (fur: Fur) => [
    new Mesh(fur.skinGeometry, fur.skin),
    new Mesh(fur.shellGeometry, fur.shells),
  ];
  body.add(...furMeshes(bodyFur));

  // Ohren: flache, spitze Blätter mit hellem Inneren
  const earProfile = [
    new Vector2(0, 0),
    new Vector2(0.24, 0.06),
    new Vector2(0.27, 0.25),
    new Vector2(0.2, 0.48),
    new Vector2(0.08, 0.66),
    new Vector2(0, 0.72),
  ];
  const earGeometry = new LatheGeometry(earProfile, 32);
  earGeometry.scale(1, 1, 0.42);
  earGeometry.computeVertexNormals();
  const earFur = createFur(earGeometry, { length: 0.07, density: 40 });
  const innerMaterial = new MeshStandardMaterial({ color: '#ffc7d3', roughness: 0.85 });
  const innerGeometry = new LatheGeometry(
    earProfile.map((p) => new Vector2(p.x * 0.62, p.y * 0.82 + 0.06)),
    24,
  );
  innerGeometry.scale(1, 1, 0.12);
  const makeEar = (side: 1 | -1) => {
    const ear = new Group();
    const inner = new Mesh(innerGeometry, innerMaterial);
    inner.position.set(0, 0, 0.08);
    ear.add(...furMeshes(earFur), inner);
    // Ansatz oben am Kopf, leicht nach außen gekippt
    const anchor = onFace(side * 0.55, 1.02, -0.12);
    ear.position.copy(anchor);
    ear.rotation.set(-0.12, side * -0.18, side * -0.32);
    body.add(ear);
    return ear;
  };
  const earLeft = makeEar(-1);
  const earRight = makeEar(1);

  // Füße
  const footGeometry = new SphereGeometry(0.26, 32, 20);
  footGeometry.scale(1.1, 0.55, 1.2);
  const footFur = createFur(footGeometry, { length: 0.05, density: 50 });
  for (const side of [-1, 1]) {
    const foot = new Group();
    foot.add(...furMeshes(footFur));
    foot.position.set(side * 0.42, -0.9, 0.32);
    body.add(foot);
  }

  // Augen: glänzend schwarz mit zwei Lichtpunkten
  const eyeMaterial = new MeshPhysicalMaterial({
    color: '#160f0c',
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const shine = new MeshBasicMaterial({ color: '#ffffff' });
  const eyes = [-1, 1].map((side) => {
    const eye = new Group();
    eye.position.copy(onFace(side * 0.36, 0.05, -0.02));
    eye.lookAt(eye.position.clone().multiplyScalar(2));
    const ball = new Mesh(new SphereGeometry(0.15, 32, 24), eyeMaterial);
    ball.scale.set(1, 1.2, 0.55);
    const big = new Mesh(new SphereGeometry(0.045, 16, 12), shine);
    big.position.set(0.05 * -side + 0.03, 0.07, 0.07);
    const small = new Mesh(new SphereGeometry(0.02, 12, 8), shine);
    small.position.set(-0.04, -0.07, 0.075);
    eye.add(ball, big, small);
    body.add(eye);
    return eye;
  });

  const ink = new MeshStandardMaterial({ color: '#1c1310', roughness: 0.6 });
  const group = (...children: Object3D[]) => {
    const g = new Group();
    g.add(...children);
    body.add(g);
    return g;
  };
  const eyesClosed = group(
    ...[-1, 1].map((side) =>
      stroke(
        [
          [side * 0.36 - 0.13, 0.02],
          [side * 0.36, -0.07],
          [side * 0.36 + 0.13, 0.02],
        ],
        0.042,
        ink,
      ),
    ),
  );
  const eyesHappy = group(
    ...[-1, 1].map((side) =>
      stroke(
        [
          [side * 0.36 - 0.13, 0.0],
          [side * 0.36, 0.14],
          [side * 0.36 + 0.13, 0.0],
        ],
        0.042,
        ink,
      ),
    ),
  );
  const brows = group(
    ...[-1, 1].map((side) =>
      stroke(
        [
          [side * 0.52, 0.22],
          [side * 0.4, 0.27],
          [side * 0.24, 0.31],
        ],
        0.042,
        ink,
      ),
    ),
  );
  const focusBrows = group(
    ...[-1, 1].map((side) =>
      stroke(
        [
          [side * 0.5, 0.27],
          [side * 0.38, 0.3],
          [side * 0.24, 0.27],
        ],
        0.042,
        ink,
      ),
    ),
  );
  const mouthSmile = group(
    stroke(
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
    stroke(
      [
        [-0.08, -0.27],
        [0, -0.21],
        [0.08, -0.27],
      ],
      0.042,
      ink,
    ),
  );
  const mouthDark = new MeshStandardMaterial({ color: '#5a1d2a', roughness: 0.7 });
  const mouthOpen = new Mesh(new CircleGeometry(0.075, 32), mouthDark);
  mouthOpen.position.copy(onFace(0, -0.24, 0.01));
  mouthOpen.lookAt(mouthOpen.position.clone().multiplyScalar(2));
  mouthOpen.scale.set(1, 0.8, 1);
  body.add(mouthOpen);
  const laugh = new Mesh(new CircleGeometry(0.11, 32, 0, Math.PI), mouthDark);
  laugh.rotation.z = Math.PI;
  const mouthLaugh = new Group();
  mouthLaugh.add(laugh);
  mouthLaugh.position.copy(onFace(0, -0.19, 0.01));
  mouthLaugh.lookAt(mouthLaugh.position.clone().multiplyScalar(2));
  body.add(mouthLaugh);
  const mouthO = new Mesh(
    new CircleGeometry(0.035, 24),
    new MeshBasicMaterial({ color: '#1c1310' }),
  );
  mouthO.position.copy(onFace(0.05, -0.24, 0.012));
  mouthO.lookAt(mouthO.position.clone().multiplyScalar(2));
  body.add(mouthO);

  // Wangen
  const cheekMaterial = new MeshBasicMaterial({
    color: '#ff6f91',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  for (const side of [-1, 1]) {
    const cheek = new Mesh(new CircleGeometry(0.1, 24), cheekMaterial);
    cheek.position.copy(onFace(side * 0.6, -0.14, 0.015));
    cheek.lookAt(cheek.position.clone().multiplyScalar(2));
    cheek.scale.set(1.3, 0.75, 1);
    body.add(cheek);
  }

  // Begleitzeichen
  const bubbleMaterial = new MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.4,
    transparent: true,
    opacity: 0.85,
  });
  const thought = [0.07, 0.1, 0.13].map((r, i) => {
    const bubble = new Mesh(new SphereGeometry(r, 20, 14), bubbleMaterial);
    bubble.position.set(0.95 + i * 0.25, 1.05 + i * 0.3, 0.2);
    root.add(bubble);
    return bubble;
  });
  const zTexture = letterTexture('z');
  const zz = [0, 1].map((i) => {
    const sprite = new Sprite(
      new SpriteMaterial({ map: zTexture, color: '#7b8494', transparent: true, depthWrite: false }),
    );
    sprite.position.set(0.95 + i * 0.3, 1.0 + i * 0.35, 0.3);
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
    sprite.position.set(x ?? 0, y ?? 0, z ?? 0);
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
  question.position.set(0.95, 1.25, 0.3);
  question.scale.setScalar(0.55);
  root.add(question);
  const sweatMaterial = new MeshPhysicalMaterial({
    color: '#8fd0ff',
    roughness: 0.05,
    transmission: 0.2,
    clearcoat: 1,
  });
  const drop = new Mesh(new SphereGeometry(0.09, 20, 16), sweatMaterial);
  drop.scale.set(1, 1.35, 0.8);
  const sweat = new Group();
  sweat.add(drop);
  sweat.position.copy(onFace(0.78, 0.38, 0.06));
  body.add(sweat);

  const shadow = new Mesh(
    new CircleGeometry(1, 48),
    new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.04;
  shadow.scale.set(1.15, 0.9, 1);
  root.add(shadow);

  const fur = [bodyFur, earFur, footFur];

  return {
    root,
    pose,
    body,
    earLeft,
    earRight,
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
      const base = new Color(hex);
      const hsl = { h: 0, s: 0, l: 0 };
      base.getHSL(hsl);
      for (const { uniforms: u } of fur) {
        u.uRoot.value.setHSL(hsl.h, Math.min(hsl.s * 1.05, 1), hsl.l * 0.72);
        u.uTip.value.setHSL(hsl.h, hsl.s, Math.min(hsl.l * 1.12, 0.85));
        u.uPatch.value.setHSL(hsl.h, Math.min(hsl.s * 0.95, 1), Math.min(hsl.l * 0.25 + 0.7, 0.92));
      }
      innerMaterial.color.set('#ffc4d0').lerp(new Color().setHSL(hsl.h, 0.6, 0.8), 0.3);
    },
    setShells(count) {
      for (const { shellGeometry, uniforms } of fur) {
        shellGeometry.instanceCount = count;
        uniforms.uLayers.value = count;
      }
    },
  };
}

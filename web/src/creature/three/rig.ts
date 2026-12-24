import {
  AdditiveBlending,
  Color,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Object3D,
  type Texture,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAccessory, fabric, wool } from '@/creature/three/accessories';
import { createFur, type Fur } from '@/creature/three/fur';
import { defaultLook, type RigLook } from '@/creature/three/look';
import { createEyes, createGlasses, disposeTree, furMeshes } from '@/creature/three/parts';
import {
  bulbTexture,
  codeTexture,
  letterTexture,
  starTexture,
  glowTexture,
  screenTexture,
} from '@/creature/three/sprites';
import { FACE_FUR, placeFacing, Surface, textures } from '@/creature/three/surface';

/** Alle beweglichen Teile des Wesens. */
export interface Rig {
  root: Group;
  /** Haltung des ganzen Körpers (Neigen, Hüpfen); darin atmet `body`. */
  pose: Group;
  body: Group;
  /** Augen samt Lidern und Brauen; wird verschoben, wenn das Wesen den Blick wandern lässt. */
  gaze: Group;
  eyes: Group[];
  loadingEyes: Object3D[];
  /** Durchscheinender Bildschirm vor den Augen, über den Code läuft; sein Licht fällt aufs Gesicht. */
  workScreen: { group: Group; glow: Sprite; frame: Sprite; code: Sprite };
  eyesClosed: Object3D;
  eyesHappy: Object3D;
  brows: Object3D;
  /** Konzentriert gesenkte Brauen beim Arbeiten. */
  focusBrows: Object3D;
  thought: Mesh[];
  zz: Sprite[];
  sparkles: Sprite[];
  bulb: Sprite;
  question: Sprite;
  sweat: Object3D;
  /** Wo Glühbirne, Denkblasen und Zz über dem Kopf schweben. */
  peak: number;
  fur: Fur[];
  setColor(hex: string): void;
  setShells(count: number): void;
  dispose(): void;
}

/** Der Körper: eine Kugel mit Polen vorn und hinten, auf den Umriss gestreckt. */
function bodyGeometry(surface: Surface) {
  const sphere = new SphereGeometry(1, 192, 96);
  sphere.rotateX(Math.PI / 2);
  sphere.deleteAttribute('normal');
  sphere.deleteAttribute('uv');
  // Nahtstellen der Kugel zusammenführen, sonst zeigt das Licht eine Kante
  const geometry = mergeVertices(sphere);
  sphere.dispose();
  const position = geometry.getAttribute('position');
  const unit = new Vector3();
  for (let i = 0; i < position.count; i++) {
    unit.fromBufferAttribute(position, i);
    const point = surface.skin(unit);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Eine Fläche, die durchhängt wie der gebogene Bildschirm: So folgen die Codezeilen seiner Kante. */
function curvedPlane() {
  const plane = new PlaneGeometry(1, 1, 24);
  const position = plane.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    position.setY(i, position.getY(i) + 0.42 * position.getX(i) ** 2);
  }
  return plane;
}

/** Baut das Wesen nach seinem Aussehen: Körper mit Fell, Augen, Zubehör, Begleitzeichen. */
export function createRig(look: RigLook = defaultLook): Rig {
  const surface = new Surface(look.shape, look.texture);
  const texture = textures[look.texture];
  const smooth = texture.length === 0;
  const root = new Group();
  const pose = new Group();
  const body = new Group();
  root.add(pose);
  pose.add(body);

  // Körper; im Gesicht kürzeres Fell
  const { face } = surface;
  const bodyFur = createFur(bodyGeometry(surface), {
    length: texture.length,
    density: texture.density,
    gloss: texture.gloss,
    grain: texture.grain,
    furScale: (x, y, z) => {
      if (z <= 0) return 1;
      const distance = Math.hypot(x / (face.spread + 0.25), (y - face.y) / 0.3);
      return FACE_FUR + (1 - FACE_FUR) * Math.min(Math.max(distance - 0.8, 0) / 0.5, 1);
    },
  });
  body.add(...furMeshes(bodyFur));

  // Augen, Lider und Brauen hängen am Blick, die Brille bleibt am Gesicht
  const gaze = new Group();
  body.add(gaze);
  const { eyes, centers, iris, dark } = createEyes(look.eyes, surface);
  const eyeColor = dark.color.clone();
  gaze.add(...eyes);
  const glasses = createGlasses(look.glasses, surface, centers, look.glassesColor);
  if (glasses) body.add(glasses);

  const ink = new MeshStandardMaterial({ color: '#160f0c', roughness: 0.5 });
  const loadingEyes = centers.map(([x, y]) => {
    const spot = surface.onFace(x, y, 0.075);
    const arc = new Mesh(new TorusGeometry(0.083, 0.017, 8, 32, Math.PI * 1.45), ink);
    const mount = new Group();
    mount.add(arc);
    gaze.add(placeFacing(mount, spot.position, spot.normal));
    return arc;
  });
  const screenPart = (map: Texture, scale: [number, number], order: number) => {
    const part = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false }));
    part.scale.set(...scale, 1);
    part.renderOrder = order;
    return part;
  };
  const workScreen = {
    group: new Group(),
    glow: screenPart(glowTexture(), [2, 1.3], 0),
    frame: screenPart(screenTexture(), [2.45, 1.2], 1),
    code: screenPart(codeTexture(), [1.9, 0.75], 2),
  };
  workScreen.glow.material.blending = AdditiveBlending;
  workScreen.glow.position.y = 0.42;
  workScreen.code.geometry = curvedPlane();
  workScreen.code.position.y = -0.04;
  workScreen.group.position.set(0, face.y - 0.2, 1.2);
  workScreen.group.add(workScreen.glow, workScreen.frame, workScreen.code);
  body.add(workScreen.group);
  const pair = (points: (x: number, y: number, side: number) => [number, number][]) => {
    const group = new Group();
    for (const [i, [x, y]] of centers.entries()) {
      group.add(surface.stroke(points(x, y, i === 0 ? -1 : 1), 0.02, ink));
    }
    gaze.add(group);
    return group;
  };
  const eyesClosed = pair((x, y) => [
    [x - 0.09, y + 0.01],
    [x, y - 0.06],
    [x + 0.09, y + 0.01],
  ]);
  const eyesHappy = pair((x, y) => [
    [x - 0.09, y - 0.035],
    [x, y + 0.065],
    [x + 0.09, y - 0.035],
  ]);
  const brows = pair((x, y, side) => [
    [x + side * 0.1, y + 0.16],
    [x, y + 0.195],
    [x - side * 0.09, y + 0.235],
  ]);
  const focusBrows = pair((x, y) => [
    [x - 0.09, y + 0.18],
    [x, y + 0.2],
    [x + 0.09, y + 0.18],
  ]);

  // Extras
  const trim = fabric('#4f7bd9');
  const yarn = wool('#4f7bd9');
  for (const item of look.accessories)
    body.add(createAccessory(item, surface, { trim, wool: yarn, color: look.accessoryColor }));

  // Begleitzeichen über und neben dem Kopf
  const peak = surface.peak + surface.furLength;
  const bubbleMaterial = new MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const thought = [0.06, 0.085, 0.11].map((r, i) => {
    const bubble = new Mesh(new SphereGeometry(r, 20, 14), bubbleMaterial);
    bubble.position.set(0.75 + i * 0.22, peak - 0.05 + i * 0.24, 0.2);
    root.add(bubble);
    return bubble;
  });
  const zTexture = letterTexture('z');
  const zz = [0, 1].map((i) => {
    const sprite = new Sprite(
      new SpriteMaterial({ map: zTexture, color: '#7b8494', transparent: true, depthWrite: false }),
    );
    sprite.scale.setScalar(0.3 + i * 0.08);
    root.add(sprite);
    return sprite;
  });
  const star = starTexture();
  const reach = Math.max(surface.outline.width, 0.9);
  const sparkles = [
    [-1.15, 0.95, 0.4, 0.4],
    [1.1, 0.55, 0.4, 0.28],
    [-0.95, -0.25, 0.5, 0.22],
  ].map(([x, y, z, s]) => {
    const sprite = new Sprite(
      new SpriteMaterial({ map: star, color: '#ffc83d', transparent: true, depthWrite: false }),
    );
    sprite.position.set((x ?? 0) * reach, y ?? 0, z ?? 0);
    sprite.scale.setScalar(s ?? 0.3);
    root.add(sprite);
    return sprite;
  });
  const bulb = new Sprite(
    new SpriteMaterial({ map: bulbTexture(), transparent: true, depthWrite: false }),
  );
  bulb.position.set(0.7, peak + 0.4, 0.3);
  bulb.scale.setScalar(0.75);
  root.add(bulb);
  const question = new Sprite(
    new SpriteMaterial({
      map: letterTexture('?'),
      color: '#7b8494',
      transparent: true,
      depthWrite: false,
    }),
  );
  question.position.set(0.85, peak + 0.2, 0.3);
  question.scale.setScalar(0.5);
  root.add(question);
  const drop = new Mesh(
    new SphereGeometry(0.07, 20, 16),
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
  const sweatSpot = surface.onFace(face.spread + 0.24, face.y + 0.22, 0.05);
  body.add(placeFacing(sweat, sweatSpot.position, sweatSpot.normal));

  const fur = [bodyFur];

  return {
    root,
    pose,
    body,
    gaze,
    eyes,
    loadingEyes,
    workScreen,
    eyesClosed,
    eyesHappy,
    brows,
    focusBrows,
    thought,
    zz,
    sparkles,
    bulb,
    question,
    sweat,
    peak,
    fur,
    setColor(hex) {
      const hsl = { h: 0, s: 0, l: 0 };
      new Color(hex).getHSL(hsl);
      for (const { uniforms: u } of fur) {
        // Glatt zeigt die Haut selbst, also in der Grundfarbe statt im dunkleren Fellansatz
        u.uRoot.value.setHSL(hsl.h, Math.min(hsl.s * 1.05, 1), hsl.l * (smooth ? 1 : 0.78));
        u.uTip.value.setHSL(hsl.h, hsl.s, Math.min(hsl.l * 1.1, 0.9));
      }
      // Iris und Stoffe in der Gegenfarbe, damit sie sich vom Fell abheben
      const opposite = (hsl.h + 0.5) % 1;
      iris.color.setHSL(opposite, 0.6, 0.5);
      // Auf sehr dunklem Fell wären dunkle Augen unsichtbar (Helligkeit so, wie man sie sieht)
      const seen = { h: 0, s: 0, l: 0 };
      new Color(hex).getHSL(seen, SRGBColorSpace);
      const light = seen.l < 0.22;
      dark.color.set(light ? '#f1ece4' : eyeColor);
      ink.color.set(light ? '#f1ece4' : '#160f0c');
      for (const cloth of [trim, yarn])
        if (look.accessoryColor) cloth.color.set(look.accessoryColor);
        else cloth.color.setHSL(opposite, 0.55, 0.55);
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

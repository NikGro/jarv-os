import type { CreatureShape, CreatureTexture } from '@jarvos/schema';
import {
  Mesh,
  QuadraticBezierCurve3,
  Quaternion,
  TubeGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { silhouette, type Silhouette } from '@/creature/silhouette';

/** Oberfläche: Haarlänge und -dichte, Glanz und wie stark einzelne Haare in der Helligkeit streuen. */
export const textures: Record<
  CreatureTexture,
  { length: number; density: number; gloss: number; grain: number }
> = {
  fluffy: { length: 0.075, density: 64, gloss: 0, grain: 0.12 },
  shaggy: { length: 0.15, density: 40, gloss: 0, grain: 0.16 },
  plush: { length: 0.035, density: 120, gloss: 0, grain: 0.08 },
  smooth: { length: 0, density: 1, gloss: 0.32, grain: 0 },
  clay: { length: 0, density: 1, gloss: 0.03, grain: 0 },
};

/** Im Gesicht ist das Fell kürzer, damit die Augen frei bleiben. */
export const FACE_FUR = 0.45;

/** Bis zu dieser Tiefe im Umriss wölbt sich der Körper auf; weiter innen ist er voll dick. */
const INFLATE = 1;

const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);

/**
 * Die Oberfläche des Körpers: der Umriss, aufgeblasen zu einem weichen Kissen.
 * Wie dick der Körper an einer Stelle ist, hängt vom Abstand zum Rand ab. So wölben sich auch
 * schmale Teile wie Ohren rund, und wo sie ansetzen, entsteht keine Falte.
 */
export class Surface {
  readonly outline: Silhouette;
  readonly furLength: number;

  constructor(shape: CreatureShape, texture: CreatureTexture) {
    this.outline = silhouette(shape);
    this.furLength = textures[texture].length;
  }

  get face() {
    return this.outline.face;
  }

  get top(): number {
    return this.outline.top;
  }

  get bottom(): number {
    return this.outline.bottom;
  }

  /** Höchster Punkt samt Ohren. */
  get peak(): number {
    let peak = 0;
    for (let i = 0; i <= 60; i++) {
      const angle = (i / 60) * Math.PI;
      peak = Math.max(peak, Math.sin(angle) * this.outline.radius(angle));
    }
    return peak;
  }

  /** Halbe Dicke des Körpers über (`x`, `y`); 0 am Rand und außerhalb. */
  thickness(x: number, y: number): number {
    // Am Rand zählt der genaue Abstand, innen der weiche; so bleibt der Umriss scharf und die Wölbung glatt
    const exact = -this.outline.distance(x, y);
    if (exact <= 0) return 0;
    const soft = -this.outline.softDistance(x, y);
    const blend = Math.min(exact / 0.25, 1);
    const inner = exact * (1 - blend) + Math.max(soft, exact * 0.5) * blend;
    const t = Math.min(Math.max(inner / INFLATE, 0), 1);
    return this.outline.depth * Math.sqrt(t * (2 - t));
  }

  /** Hautpunkt zu einem Punkt der Einheitskugel: in der Ebene auf den Umriss gestreckt. */
  skin(unit: Vector3): Vector3 {
    const r = this.outline.radius(Math.atan2(unit.y, unit.x));
    const x = unit.x * r;
    const y = unit.y * r;
    return new Vector3(x, y, Math.sign(unit.z) * this.thickness(x, y));
  }

  /** Wie weit ein Punkt innen (< 0) oder außen (> 0) liegt, ohne echten Abstand. */
  #level(x: number, y: number, z: number): number {
    const distance = this.outline.distance(x, y);
    return distance > 0 ? distance + Math.abs(z) : Math.abs(z) - this.thickness(x, y);
  }

  /** Nach außen zeigende Richtung der Haut an einem Hautpunkt. */
  normal(point: Vector3): Vector3 {
    const h = 1e-3;
    const { x, y, z } = point;
    return new Vector3(
      this.#level(x + h, y, z) - this.#level(x - h, y, z),
      this.#level(x, y + h, z) - this.#level(x, y - h, z),
      this.#level(x, y, z + h) - this.#level(x, y, z - h),
    ).normalize();
  }

  /** Hautpunkt in einer Richtung vom Mittelpunkt aus. */
  inDirection(direction: Vector3): Vector3 {
    const d = direction.clone().normalize();
    let inside = 0;
    let outside = 2.5;
    for (let i = 0; i < 24; i++) {
      const mid = (inside + outside) / 2;
      if (this.#level(d.x * mid, d.y * mid, d.z * mid) < 0) inside = mid;
      else outside = mid;
    }
    return d.multiplyScalar((inside + outside) / 2);
  }

  /** Hautpunkt auf der Vorderseite über (`x`, `y`). */
  front(x: number, y: number): Vector3 {
    return new Vector3(x, y, this.thickness(x, y));
  }

  /** Punkt knapp über dem kurzen Gesichtsfell; `lift` hebt ihn weiter an. */
  onFace(x: number, y: number, lift = 0): { position: Vector3; normal: Vector3 } {
    const skin = this.front(x, y);
    const normal = this.normal(skin);
    const position = skin.addScaledVector(normal, this.furLength * FACE_FUR * 1.1 + lift);
    return { position, normal };
  }

  /** Punkt über dem Fell in einer Richtung (für Zubehör, das auf dem Fell aufliegt). */
  onFur(direction: Vector3, lift = 0): { position: Vector3; normal: Vector3 } {
    const skin = this.inDirection(direction);
    const normal = this.normal(skin);
    const position = skin.addScaledVector(normal, this.furLength * 0.85 + lift);
    return { position, normal };
  }

  /** Halbe Breite und halbe Tiefe des Körpers rund um die Höhe `y` (größter Wert im Band ±`band`). */
  girth(y: number, band = 0): { width: number; depth: number } {
    let width = 0;
    let depth = 0;
    for (let i = -2; i <= 2; i++) {
      const at = y + (i / 2) * band;
      let w = 0;
      while (w < 2 && this.outline.inside(w + 0.01, at)) w += 0.01;
      width = Math.max(width, w);
      depth = Math.max(depth, this.front(0, at).z);
    }
    return { width, depth };
  }

  /** Ein Strich (geschlossene Augen, Brauen) als Röhre auf dem Gesicht. */
  stroke(points: [number, number][], radius: number, material: Material, lift = 0.02): Mesh {
    const [a, b, c] = points.map(([x, y]) => this.onFace(x, y, lift).position) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    return new Mesh(new TubeGeometry(new QuadraticBezierCurve3(a, b, c), 16, radius, 6), material);
  }
}

/** Setzt ein Teil an einen Punkt und dreht seine Vorderseite (+z) entlang `normal`. */
export function placeFacing<T extends Object3D>(object: T, position: Vector3, normal: Vector3): T {
  object.position.copy(position);
  object.quaternion.copy(new Quaternion().setFromUnitVectors(FRONT, normal));
  return object;
}

/** Setzt ein Teil an einen Punkt und richtet seine Oberseite (+y) entlang `normal` auf. */
export function placeUpright<T extends Object3D>(object: T, position: Vector3, normal: Vector3): T {
  object.position.copy(position);
  object.quaternion.copy(new Quaternion().setFromUnitVectors(UP, normal));
  return object;
}

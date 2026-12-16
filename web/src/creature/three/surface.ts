import type { CreatureShape, CreatureTexture } from '@jarvos/schema';
import { Mesh, QuadraticBezierCurve3, TubeGeometry, Vector3, type Material } from 'three';

/** Maße je Körperform: Streckung und wie stark der Körper unten ausläuft. */
const shapes: Record<CreatureShape, { scale: Vector3; bulge: number }> = {
  round: { scale: new Vector3(1.04, 0.94, 0.96), bulge: 0.07 },
  tall: { scale: new Vector3(0.88, 1.06, 0.9), bulge: 0.1 },
  wide: { scale: new Vector3(1.22, 0.84, 1.02), bulge: 0.05 },
};

/** Fell je Oberfläche: Länge der Haare und Dichte; glatt hat keine Haare. */
export const textures: Record<CreatureTexture, { length: number; density: number }> = {
  fluffy: { length: 0.13, density: 30 },
  plush: { length: 0.055, density: 64 },
  smooth: { length: 0, density: 1 },
};

/** Im Gesicht ist das Fell kürzer, damit Augen und Mund frei bleiben. */
export const FACE_FUR = 0.22;

/** Die Oberfläche des Körpers: Form, Fell und Punkte darauf für Gesicht und Zubehör. */
export class Surface {
  readonly scale: Vector3;
  readonly bulge: number;
  readonly furLength: number;

  constructor(shape: CreatureShape, texture: CreatureTexture) {
    const { scale, bulge } = shapes[shape];
    this.scale = scale;
    this.bulge = bulge;
    this.furLength = textures[texture].length;
  }

  /** Abstand der Haut vom Mittelpunkt in einer Richtung, vor der Streckung. */
  radius(direction: Vector3): number {
    return 1 + this.bulge * -direction.y + 0.03 * direction.z;
  }

  /** Punkt auf der Haut in einer Richtung. */
  point(direction: Vector3, lift = 0): Vector3 {
    const d = direction.clone().normalize();
    return d.multiplyScalar(this.radius(d) + lift).multiply(this.scale);
  }

  /**
   * Punkt in Blickrichtung (Gier, Nick in Bogenmaß), knapp über dem kurzen Gesichtsfell.
   * `lift` hebt ihn weiter an.
   */
  onFace(yaw: number, pitch: number, lift = 0): Vector3 {
    const direction = new Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );
    return this.point(direction, this.furLength * FACE_FUR * 1.15 + lift);
  }

  /** Punkt über dem Fell (für Zubehör, das auf dem Fell aufliegt). */
  onFur(direction: Vector3, lift = 0): Vector3 {
    return this.point(direction, this.furLength * 0.8 + lift);
  }

  /** Unterkante des Körpers. */
  get bottom(): number {
    return -this.scale.y * (1 + this.bulge);
  }

  /** Oberkante des Körpers. */
  get top(): number {
    return this.scale.y * (1 - this.bulge);
  }

  /** Ein Strich (Mund, Brauen, geschlossene Augen) als Röhre auf dem Gesicht. */
  stroke(points: [number, number][], radius: number, material: Material, lift = 0.03): Mesh {
    const [a, b, c] = points.map(([yaw, pitch]) => this.onFace(yaw, pitch, lift)) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    return new Mesh(new TubeGeometry(new QuadraticBezierCurve3(a, b, c), 16, radius, 6), material);
  }
}

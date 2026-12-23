/**
 * Zeichnet das Wesen in einem eigenen Thread. Der Browser wartet nach jedem Bild auf die
 * Grafikkarte; in der Seite selbst hielte das jedes Mal die ganze Oberfläche an. Aufträge kommen
 * von `stage.ts`, fertige Bilder gehen dorthin zurück.
 */
import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import type { GazeTarget } from '@/creature/gaze';
import type { GestureCue } from '@/creature/gesture-cue';
import type { Mood } from '@/creature/mood';
import { createPoseState, updatePose, type PoseState } from '@/creature/three/animate';
import { MAX_SHELLS } from '@/creature/three/fur';
import type { RigLook } from '@/creature/three/look';
import { createRig, type Rig } from '@/creature/three/rig';

/** Ein Bild des Wesens für eine Stelle der Oberfläche. */
export interface DrawOrder {
  /** Die Stelle; jede behält ihre eigene Haltung zwischen den Bildern. */
  id: number;
  /** Größe in CSS-Pixeln und in echten. */
  size: number;
  pixels: number;
  now: number;
  mood: Mood;
  look: GazeTarget | null;
  motion: boolean;
  cue: GestureCue | null;
}

export type PainterOrder =
  | ({ type: 'draw' } & DrawOrder)
  | { type: 'remove'; id: number }
  | { type: 'look'; look: RigLook }
  | { type: 'color'; color: string };

export type PainterAnswer =
  | { type: 'ready' }
  /** Hier gibt es kein WebGL. */
  | { type: 'failed'; reason: string }
  /** Die Grafikkarte hatte alles vergessen: bitte neu bestellen. */
  | { type: 'restored' }
  | { type: 'drawn'; id: number; image: ImageBitmap };

/** Wie viele Fell-Schichten bei welcher Größe (CSS-Pixel). */
function shellsFor(size: number): number {
  if (size >= 96) return MAX_SHELLS;
  if (size >= 48) return 22;
  return 12;
}

function answer(message: PainterAnswer, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

class Painter {
  readonly #surface = new OffscreenCanvas(1, 1);
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(30, 1, 0.1, 50);
  readonly #poses = new Map<number, { pose: PoseState; last: number }>();
  #rig: Rig;
  #color = '';

  constructor() {
    this.#renderer = new WebGLRenderer({
      canvas: this.#surface,
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
    this.#renderer.outputColorSpace = SRGBColorSpace;
    this.#renderer.setClearColor(0x000000, 0);
    this.#rig = createRig();
    this.#scene.add(this.#rig.root);
    const key = new DirectionalLight('#ffffff', 2.2);
    key.position.set(2, 4, 5);
    this.#scene.add(key, new HemisphereLight('#fff4e8', '#6d5a52', 1.4));
    this.#camera.position.set(0, 0.5, 6.3);
    this.#camera.lookAt(0, 0.3, 0);
    this.#surface.addEventListener('webglcontextrestored', () => {
      answer({ type: 'restored' });
    });
  }

  /** Baut das Wesen mit neuem Aussehen. */
  setLook(look: RigLook): void {
    let rig: Rig;
    try {
      rig = createRig(look);
    } catch (error) {
      // Ein unbekanntes Aussehen (z. B. von einem neueren Core) lässt das bisherige Wesen stehen
      console.warn('Aussehen nicht darstellbar', error);
      return;
    }
    this.#scene.remove(this.#rig.root);
    this.#rig.dispose();
    this.#rig = rig;
    if (this.#color) rig.setColor(this.#color);
    this.#scene.add(rig.root);
  }

  setColor(color: string): void {
    this.#color = color;
    this.#rig.setColor(color);
  }

  remove(id: number): void {
    this.#poses.delete(id);
  }

  draw({ id, size, pixels, now, mood, look, motion, cue }: DrawOrder): ImageBitmap {
    const entry = this.#poses.get(id) ?? { pose: createPoseState(mood, now), last: now };
    this.#poses.set(id, entry);
    // Das erste Bild trägt die Zeit seines Beginns und kann vor der Anmeldung liegen
    const dt = Math.min(Math.max(now - entry.last, 0) / 1000, 0.1);
    entry.last = now;
    updatePose(entry.pose, this.#rig, { mood, now, dt, look, motion, cue });
    this.#rig.setShells(shellsFor(size));
    if (this.#surface.width !== pixels) this.#renderer.setSize(pixels, pixels, false);
    this.#renderer.render(this.#scene, this.#camera);
    return this.#surface.transferToImageBitmap();
  }
}

try {
  const painter = new Painter();
  self.addEventListener('message', ({ data }: MessageEvent<PainterOrder>) => {
    switch (data.type) {
      case 'draw': {
        const image = painter.draw(data);
        answer({ type: 'drawn', id: data.id, image }, [image]);
        break;
      }
      case 'remove':
        painter.remove(data.id);
        break;
      case 'look':
        painter.setLook(data.look);
        break;
      case 'color':
        painter.setColor(data.color);
    }
  });
  answer({ type: 'ready' });
} catch (error) {
  answer({ type: 'failed', reason: String(error) });
}

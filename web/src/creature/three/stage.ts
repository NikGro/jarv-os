import { observeGaze, type GazeTarget } from '@/creature/gaze';
import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import type { GestureCue } from '@/creature/gesture';
import type { Mood } from '@/creature/mood';
import { createPoseState, updatePose, type PoseState } from '@/creature/three/animate';
import { MAX_SHELLS } from '@/creature/three/fur';
import { defaultLook, type RigLook } from '@/creature/three/look';
import { createRig, type Rig } from '@/creature/three/rig';

/** Was eine Stelle in der Oberfläche vom Wesen zeigen will. */
export interface CreatureView {
  canvas: HTMLCanvasElement;
  mood: Mood;
  /** Ohne Bewegung: wird einmal gezeichnet und erst bei Änderungen wieder. */
  still: boolean;
  /** Die Augen folgen dem Zeiger. */
  follow: boolean;
  /** Geste, die gerade läuft. */
  cue: GestureCue | null;
}

interface Entry {
  view: CreatureView;
  pose: PoseState;
  visible: boolean;
  dirty: boolean;
  last: number;
}

const FRAME_MS = 1000 / 30;

/** Wie viele Fell-Schichten bei welcher Größe (CSS-Pixel). */
function shellsFor(size: number): number {
  if (size >= 96) return MAX_SHELLS;
  if (size >= 48) return 22;
  return 12;
}

/**
 * Ein einziger WebGL-Kontext für alle Wesen auf der Seite: Jede Darstellung wird
 * nacheinander gezeichnet und in ihre eigene Leinwand kopiert. So gibt es kein
 * Limit an Kontexten, und unsichtbare oder ruhende Wesen kosten nichts.
 */
class Stage {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(30, 1, 0.1, 50);
  #rig: Rig;
  #look = JSON.stringify(defaultLook);
  readonly #entries = new Map<HTMLCanvasElement, Entry>();
  readonly #observer: IntersectionObserver;
  readonly #motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  #frame = 0;
  #pointer: GazeTarget | null = null;
  #color = '';
  #lastFrame = 0;

  constructor() {
    this.#renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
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

    this.#observer = new IntersectionObserver((records) => {
      for (const record of records) {
        const entry = this.#entries.get(record.target as HTMLCanvasElement);
        if (!entry) continue;
        entry.visible = record.isIntersecting;
        entry.dirty = true;
      }
      this.#schedule();
    });
    observeGaze((point) => {
      this.#pointer = point;
    });
    document.addEventListener('visibilitychange', () => {
      this.#schedule();
    });
    this.#renderer.domElement.addEventListener('webglcontextrestored', () => {
      for (const entry of this.#entries.values()) entry.dirty = true;
      this.#schedule();
    });
  }

  /**
   * Meldet eine Leinwand an und zeichnet sie gleich, wenn sie zu sehen ist. Aus einem
   * Layout-Effekt aufgerufen steht das Wesen so schon im ersten Bild, statt kurz zu fehlen,
   * bis der Beobachter die Sichtbarkeit meldet.
   */
  add(view: CreatureView): void {
    const now = performance.now();
    const rect = view.canvas.getBoundingClientRect();
    const entry: Entry = {
      view,
      pose: createPoseState(view.mood, now),
      visible:
        rect.width > 0 &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth,
      dirty: true,
      last: now,
    };
    this.#entries.set(view.canvas, entry);
    this.#observer.observe(view.canvas);
    if (entry.visible && !document.hidden) this.#draw(entry, now);
    this.#schedule();
  }

  update(view: CreatureView): void {
    const entry = this.#entries.get(view.canvas);
    if (!entry) return;
    entry.view = view;
    entry.dirty = true;
    this.#schedule();
  }

  remove(canvas: HTMLCanvasElement): void {
    this.#entries.delete(canvas);
    this.#observer.unobserve(canvas);
  }

  /** Baut das Wesen neu, wenn sich sein Aussehen geändert hat. */
  setLook(look: RigLook): void {
    const key = JSON.stringify(look);
    if (key === this.#look) return;
    this.#look = key;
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
    if (this.#color) this.#rig.setColor(this.#color);
    this.#scene.add(this.#rig.root);
    for (const entry of this.#entries.values()) entry.dirty = true;
    this.#schedule();
  }

  setColor(color: string): void {
    if (color === this.#color) return;
    this.#color = color;
    this.#rig.setColor(color);
    for (const entry of this.#entries.values()) entry.dirty = true;
    this.#schedule();
  }

  #animated(entry: Entry): boolean {
    return entry.visible && !entry.view.still && !this.#motion.matches;
  }

  #schedule(): void {
    if (this.#frame || document.hidden) return;
    const needed = [...this.#entries.values()].some(
      (entry) => entry.visible && (entry.dirty || this.#animated(entry)),
    );
    if (needed) this.#frame = requestAnimationFrame(this.#render);
  }

  #render = (now: number): void => {
    this.#frame = 0;
    // Bewegung läuft mit höchstens 30 Bildern pro Sekunde, das schont den Akku
    const settled = [...this.#entries.values()].every((entry) => !entry.dirty);
    if (settled && now - this.#lastFrame < FRAME_MS) {
      this.#schedule();
      return;
    }
    this.#lastFrame = now;
    for (const entry of this.#entries.values()) {
      if (!entry.visible || !(entry.dirty || this.#animated(entry))) continue;
      this.#draw(entry, now);
    }
    this.#schedule();
  };

  #draw(entry: Entry, now: number): void {
    const { canvas, mood, still, follow, cue } = entry.view;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const pixels = Math.round(rect.width * ratio);
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = canvas.height = pixels;
    }

    const motion = !still && !this.#motion.matches;
    let look: { x: number; y: number } | null = null;
    if (follow && motion && this.#pointer?.caret) look = this.#pointer;
    else if (follow && motion && this.#pointer) {
      const dx = this.#pointer.x - (rect.left + rect.width / 2);
      const dy = this.#pointer.y - (rect.top + rect.height / 2);
      const reach = Math.max(window.innerWidth, window.innerHeight) / 2;
      look = { x: Math.max(-1, Math.min(1, dx / reach)), y: Math.max(-1, Math.min(1, dy / reach)) };
    }
    // Das erste Bild trägt die Zeit seines Beginns und kann vor der Anmeldung liegen
    const dt = Math.min(Math.max(now - entry.last, 0) / 1000, 0.1);
    entry.last = now;
    updatePose(entry.pose, this.#rig, { mood, now, dt, look, motion, cue });
    this.#paint(canvas, shellsFor(rect.width));
    entry.dirty = false;
  }

  /** Das Wesen, wie es ruhig dasitzt, als PNG (Data-URL). */
  picture(pixels: number): string {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = pixels;
    const now = performance.now();
    updatePose(createPoseState('awake', now), this.#rig, {
      mood: 'awake',
      now,
      dt: 0,
      look: null,
      motion: false,
      cue: null,
    });
    this.#paint(canvas, MAX_SHELLS);
    return canvas.toDataURL('image/png');
  }

  /** Zeichnet das Wesen in seiner jetzigen Haltung und kopiert es in die Leinwand. */
  #paint(canvas: HTMLCanvasElement, shells: number): void {
    const pixels = canvas.width;
    const target = this.#renderer.domElement;
    if (target.width < pixels || target.height < pixels) {
      this.#renderer.setSize(
        Math.max(pixels, target.width),
        Math.max(pixels, target.height),
        false,
      );
    }
    this.#rig.setShells(shells);
    this.#renderer.setViewport(0, 0, pixels, pixels);
    this.#renderer.setScissor(0, 0, pixels, pixels);
    this.#renderer.setScissorTest(true);
    this.#renderer.render(this.#scene, this.#camera);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, pixels, pixels);
    context.drawImage(target, 0, target.height - pixels, pixels, pixels, 0, 0, pixels, pixels);
  }
}

let stage: Stage | null | undefined;

/** Der gemeinsame Renderer, oder `null`, wenn der Browser kein WebGL kann. */
export function getStage(): Stage | null {
  if (stage !== undefined) return stage;
  try {
    stage = new Stage();
  } catch (error) {
    console.warn('Kein WebGL, das Wesen wird in 2D gezeigt', error);
    stage = null;
  }
  return stage;
}

export type { Stage };

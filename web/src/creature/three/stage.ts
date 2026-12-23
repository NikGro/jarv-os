import { observeGaze, type GazeTarget } from '@/creature/gaze';
import type { GestureCue } from '@/creature/gesture-cue';
import type { Mood } from '@/creature/mood';
import { defaultLook, type RigLook } from '@/creature/three/look';
import type { DrawOrder, PainterAnswer, PainterOrder } from '@/creature/three/painter';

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
  id: number;
  view: CreatureView;
  visible: boolean;
  dirty: boolean;
}

const FRAME_MS = 1000 / 30;
/** Länger wartet auch ein langsames Gerät nicht auf das nächste Bild. */
const MAX_FRAME_MS = 250;

/**
 * Alle Wesen auf der Seite. Gezeichnet werden sie nacheinander in einem eigenen Thread
 * (`painter.ts`); hier steht, welche zu sehen sind und wann sie ein neues Bild brauchen.
 * Das nächste wird erst bestellt, wenn das letzte da ist, und das Zeichnen nimmt höchstens die
 * halbe Zeit: So bleibt auch auf schwachen Geräten genug Grafikleistung für die Oberfläche.
 * Unsichtbare oder ruhende Wesen kosten nichts.
 */
export class Stage {
  readonly #painter: Worker;
  #look = JSON.stringify(defaultLook);
  readonly #entries = new Map<HTMLCanvasElement, Entry>();
  /** Bestellte Bilder und wohin sie gehen. */
  readonly #ordered = new Map<number, (image: ImageBitmap) => void>();
  readonly #observer: IntersectionObserver;
  readonly #motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  #lastId = 0;
  #frame = 0;
  #pointer: GazeTarget | null = null;
  #color = '';
  #lastFrame = 0;
  #frameMs = FRAME_MS;
  /** Wann die laufenden Bestellungen begannen. */
  #orderedAt = 0;

  constructor(painter: Worker) {
    this.#painter = painter;
    painter.addEventListener('message', ({ data }: MessageEvent<PainterAnswer>) => {
      if (data.type === 'restored') this.#redraw();
      if (data.type !== 'drawn') return;
      const deliver = this.#ordered.get(data.id);
      this.#ordered.delete(data.id);
      deliver?.(data.image);
      if (!this.#ordered.size) {
        const spent = performance.now() - this.#orderedAt;
        this.#frameMs = Math.min(MAX_FRAME_MS, Math.max(FRAME_MS, 2 * spent));
      }
      this.#schedule();
    });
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
  }

  /** Meldet eine Leinwand an und bestellt ihr Bild gleich, wenn sie zu sehen ist. */
  add(view: CreatureView): void {
    const rect = view.canvas.getBoundingClientRect();
    const entry: Entry = {
      id: ++this.#lastId,
      view,
      visible:
        rect.width > 0 &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth,
      dirty: true,
    };
    this.#entries.set(view.canvas, entry);
    this.#observer.observe(view.canvas);
    if (entry.visible && !document.hidden) this.#draw(entry, performance.now());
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
    const entry = this.#entries.get(canvas);
    if (!entry) return;
    this.#entries.delete(canvas);
    this.#observer.unobserve(canvas);
    this.#send({ type: 'remove', id: entry.id });
  }

  /** Baut das Wesen neu, wenn sich sein Aussehen geändert hat. */
  setLook(look: RigLook): void {
    const key = JSON.stringify(look);
    if (key === this.#look) return;
    this.#look = key;
    this.#send({ type: 'look', look });
    this.#redraw();
  }

  setColor(color: string): void {
    if (color === this.#color) return;
    this.#color = color;
    this.#send({ type: 'color', color });
    this.#redraw();
  }

  /** Das Wesen, wie es ruhig dasitzt, als PNG (Data-URL). */
  async picture(pixels: number): Promise<string> {
    const id = ++this.#lastId;
    const image = await new Promise<ImageBitmap>((resolve) => {
      this.#order(
        {
          id,
          size: pixels,
          pixels,
          now: performance.now(),
          mood: 'awake',
          look: null,
          motion: false,
          cue: null,
        },
        resolve,
      );
      this.#send({ type: 'remove', id });
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = pixels;
    canvas.getContext('2d')?.drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  #send(order: PainterOrder): void {
    this.#painter.postMessage(order);
  }

  #order(order: DrawOrder, deliver: (image: ImageBitmap) => void): void {
    if (!this.#ordered.size) this.#orderedAt = performance.now();
    this.#ordered.set(order.id, deliver);
    this.#send({ type: 'draw', ...order });
  }

  #redraw(): void {
    for (const entry of this.#entries.values()) entry.dirty = true;
    this.#schedule();
  }

  #animated(entry: Entry): boolean {
    return entry.visible && !entry.view.still && !this.#motion.matches;
  }

  #schedule(): void {
    if (this.#frame || this.#ordered.size || document.hidden) return;
    const needed = [...this.#entries.values()].some(
      (entry) => entry.visible && (entry.dirty || this.#animated(entry)),
    );
    if (needed) this.#frame = requestAnimationFrame(this.#render);
  }

  #render = (now: number): void => {
    this.#frame = 0;
    // Bewegung läuft mit höchstens 30 Bildern pro Sekunde, das schont den Akku
    const settled = [...this.#entries.values()].every((entry) => !entry.dirty);
    if (settled && now - this.#lastFrame < this.#frameMs) {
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
    const { id } = entry;
    const { canvas, mood, still, follow, cue } = entry.view;
    if (this.#ordered.has(id)) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const motion = !still && !this.#motion.matches;
    let look: GazeTarget | null = null;
    if (follow && motion && this.#pointer?.caret) look = this.#pointer;
    else if (follow && motion && this.#pointer) {
      const dx = this.#pointer.x - (rect.left + rect.width / 2);
      const dy = this.#pointer.y - (rect.top + rect.height / 2);
      const reach = Math.max(window.innerWidth, window.innerHeight) / 2;
      look = { x: Math.max(-1, Math.min(1, dx / reach)), y: Math.max(-1, Math.min(1, dy / reach)) };
    }
    entry.dirty = false;
    const pixels = Math.round(rect.width * ratio);
    this.#order({ id, size: rect.width, pixels, now, mood, look, motion, cue }, (image) => {
      canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(image);
    });
  }
}

/** Startet den Thread fürs Zeichnen; `null`, wenn der Browser dort kein WebGL kann. */
export function openStage(): Promise<Stage | null> {
  return new Promise((resolve) => {
    const painter = new Worker(new URL('./painter.ts', import.meta.url), { type: 'module' });
    const fail = (reason: unknown) => {
      console.warn('Das Wesen wird in 2D gezeigt', reason);
      painter.terminate();
      resolve(null);
    };
    painter.addEventListener('error', (event) => {
      fail(event.message);
    });
    painter.addEventListener('message', ({ data }: MessageEvent<PainterAnswer>) => {
      if (data.type === 'ready') resolve(new Stage(painter));
      else if (data.type === 'failed') fail(data.reason);
    });
  });
}

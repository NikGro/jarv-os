import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pillar } from '@jarvos/schema';
import { Emitter } from './emitter.js';

/** Die festen Wissensbereiche, die in jedem Gespräch komplett mitgeladen werden. */
export const pillars = {
  character: { file: 'charakter.md', limit: 2000 },
  user: { file: 'nutzer.md', limit: 3000 },
} as const satisfies Record<Pillar, { file: string; limit: number }>;

export class LimitError extends Error {}

const defaults: Record<Pillar, string> = {
  character: [
    'Freundlich, direkt und hilfsbereit. Duzt den Nutzer.',
    'Fasst sich kurz und kommt auf den Punkt.',
    'Erledigt Dinge lieber selbst, statt nur zu erklären, wie es geht.',
  ].join('\n'),
  user: '',
};

/**
 * Charakter und Nutzer als Markdown-Dateien mit festen Zeichenlimits.
 * Ist ein Limit erreicht, schlägt das Schreiben fehl. Es wird nie still gekürzt.
 */
export class Knowledge {
  readonly #dir: string;
  /** Meldet jede gespeicherte Änderung. */
  readonly changes = new Emitter();

  constructor(dir: string) {
    this.#dir = dir;
    mkdirSync(dir, { recursive: true });
    for (const [pillar, { file }] of Object.entries(pillars)) {
      const path = join(dir, file);
      if (!existsSync(path)) writeFileSync(path, defaults[pillar as Pillar]);
    }
  }

  read(pillar: Pillar): string {
    return readFileSync(join(this.#dir, pillars[pillar].file), 'utf8');
  }

  write(pillar: Pillar, content: string): void {
    const { file, limit } = pillars[pillar];
    const text = content.trim();
    if (text.length > limit) {
      throw new LimitError(
        `Zu lang: ${String(text.length)} von ${String(limit)} Zeichen. Bitte verdichten oder Details auslagern.`,
      );
    }
    writeFileSync(join(this.#dir, file), text);
    this.changes.emit();
  }

  /** Auslastung für die Anzeige im Prompt, z. B. „2.410 / 3.000“. */
  usage(pillar: Pillar): { used: number; limit: number } {
    return { used: this.read(pillar).length, limit: pillars[pillar].limit };
  }
}

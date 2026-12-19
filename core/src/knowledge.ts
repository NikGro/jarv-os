import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pillar } from '@jarvos/schema';
import { Emitter } from './emitter.js';

/**
 * Die festen Wissensbereiche, die in jedem Gespräch komplett mitgeladen werden. Den
 * Charakter gibt es einmal für alle als Datei; Wissen über den Nutzer und seine Regeln je
 * Person als eine Datei in ihrem Ordner.
 */
export const pillars = {
  character: { file: 'charakter.md', limit: 2000 },
  user: { dir: 'nutzer', limit: 3000 },
  rules: { dir: 'regeln', limit: 2000 },
} as const satisfies Record<Pillar, ({ file: string } | { dir: string }) & { limit: number }>;

/** Die Bereiche, die es je Person gibt. */
const PERSONAL = ['user', 'rules'] as const;
/** Wo das Nutzerwissen aus der Zeit vor den Konten lag. */
const LEGACY_USER_FILE = 'nutzer.md';
const PERSON_ID = /^[\w-]{1,64}$/;

export class LimitError extends Error {}

const defaultCharacter = [
  'Freundlich, direkt und hilfsbereit. Duzt den Nutzer.',
  'Fasst sich kurz und kommt auf den Punkt.',
  'Erledigt Dinge lieber selbst, statt nur zu erklären, wie es geht.',
].join('\n');

/**
 * Charakter, Nutzer und Regeln als Markdown-Dateien mit festen Zeichenlimits.
 * Ist ein Limit erreicht, schlägt das Schreiben fehl. Es wird nie still gekürzt.
 */
export class Knowledge {
  readonly #dir: string;
  /** Meldet jede gespeicherte Änderung. */
  readonly changes = new Emitter();

  constructor(dir: string) {
    this.#dir = dir;
    for (const pillar of PERSONAL) mkdirSync(join(dir, pillars[pillar].dir), { recursive: true });
    const character = join(dir, pillars.character.file);
    if (!existsSync(character)) writeFileSync(character, defaultCharacter);
  }

  /** Liest einen Bereich; `user` und `rules` gehören zu `person` und sind ohne Person leer. */
  read(pillar: Pillar, person: string | null = null): string {
    const path = this.#path(pillar, person);
    return path && existsSync(path) ? readFileSync(path, 'utf8') : '';
  }

  write(pillar: Pillar, content: string, person: string | null = null): void {
    const path = this.#path(pillar, person);
    if (!path) throw new LimitError('Ohne Person gibt es diesen Bereich nicht.');
    const { limit } = pillars[pillar];
    const text = content.trim();
    if (text.length > limit) {
      throw new LimitError(
        `Zu lang: ${String(text.length)} von ${String(limit)} Zeichen. Bitte verdichten oder Details auslagern.`,
      );
    }
    writeFileSync(path, text);
    this.changes.emit();
  }

  /** Auslastung für die Anzeige im Prompt, z. B. „2.410 / 3.000“. */
  usage(pillar: Pillar, person: string | null = null): { used: number; limit: number } {
    return { used: this.read(pillar, person).length, limit: pillars[pillar].limit };
  }

  /** Vergisst alles über eine Person, deren Konto entfernt wurde. */
  forget(person: string): void {
    for (const pillar of PERSONAL) {
      const path = this.#path(pillar, person);
      if (path) rmSync(path, { force: true });
    }
    this.changes.emit();
  }

  /** Übernimmt das Nutzerwissen aus der Zeit vor den Konten für die erste Person. */
  adoptLegacy(person: string): void {
    const legacy = join(this.#dir, LEGACY_USER_FILE);
    const path = this.#path('user', person);
    if (path && existsSync(legacy) && !existsSync(path)) renameSync(legacy, path);
  }

  #path(pillar: Pillar, person: string | null): string | null {
    if (pillar === 'character') return join(this.#dir, pillars.character.file);
    if (!person || !PERSON_ID.test(person)) return null;
    return join(this.#dir, pillars[pillar].dir, `${person}.md`);
  }
}

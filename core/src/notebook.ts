import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { NotebookEntry, NotebookMatch } from '@jarvos/schema';
import { Emitter } from './emitter.js';

/** Fehler durch einen ungültigen Pfad oder eine fehlende Datei. */
export class NotebookError extends Error {}

/** Inhaltsverzeichnis eines Ordners, das der Agent pflegt. */
export const INDEX_FILE = 'index.md';

/**
 * Das Notizbuch: ein echtes Dateisystem mit Markdown-Dateien. Der Agent legt Ordner an,
 * pflegt Inhaltsverzeichnisse und räumt um. Pfade sind immer relativ zum Notizbuch.
 */
export class Notebook {
  readonly #root: string;
  /** Meldet jede Änderung an Dateien oder Ordnern. */
  readonly changes = new Emitter();

  constructor(root: string) {
    this.#root = resolve(root);
    mkdirSync(this.#root, { recursive: true });
  }

  /** Inhalt eines Ordners, Ordner zuerst. `recursive` liefert alle Dateien darunter. */
  list(path = '', recursive = false): NotebookEntry[] {
    const dir = this.#resolve(path);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      throw new NotebookError(`Kein Ordner: ${path}`);
    }
    const entries = readdirSync(dir, { withFileTypes: true, recursive })
      .filter((entry) => !entry.name.startsWith('.'))
      .filter((entry) => entry.isDirectory() || entry.name.endsWith('.md'))
      .map((entry) => ({
        path: this.#relative(join(entry.parentPath, entry.name)),
        type: entry.isDirectory() ? ('folder' as const) : ('file' as const),
      }));
    return entries.sort((a, b) =>
      a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'folder' ? -1 : 1,
    );
  }

  read(path: string): string {
    const file = this.#resolveFile(path);
    if (!existsSync(file)) throw new NotebookError(`Datei nicht gefunden: ${path}`);
    return readFileSync(file, 'utf8');
  }

  /** Legt die Datei samt fehlender Ordner an oder überschreibt sie. */
  write(path: string, content: string): void {
    const file = this.#resolveFile(path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content.endsWith('\n') ? content : `${content}\n`);
    this.changes.emit();
  }

  /** Löscht eine Datei oder einen ganzen Ordner. */
  delete(path: string): void {
    const target = this.#resolve(path);
    if (target === this.#root)
      throw new NotebookError('Das Notizbuch selbst kann nicht gelöscht werden');
    if (!existsSync(target)) throw new NotebookError(`Nicht gefunden: ${path}`);
    rmSync(target, { recursive: true });
    this.changes.emit();
  }

  /** Sucht ohne Beachtung der Groß- und Kleinschreibung in allen Dateien. */
  search(query: string, limit = 30): NotebookMatch[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const matches: NotebookMatch[] = [];
    for (const { path, type } of this.list('', true)) {
      if (type !== 'file') continue;
      this.read(path)
        .split('\n')
        .forEach((text, index) => {
          if (text.toLowerCase().includes(needle)) {
            matches.push({ path, line: index + 1, text: text.trim() });
          }
        });
      if (matches.length >= limit) break;
    }
    return matches.slice(0, limit);
  }

  #resolve(path: string): string {
    const target = resolve(this.#root, path);
    if (target !== this.#root && !target.startsWith(this.#root + sep)) {
      throw new NotebookError(`Pfad liegt außerhalb des Notizbuchs: ${path}`);
    }
    return target;
  }

  #resolveFile(path: string): string {
    if (!path.endsWith('.md')) throw new NotebookError(`Nur Markdown-Dateien (.md): ${path}`);
    return this.#resolve(path);
  }

  #relative(absolute: string): string {
    return relative(this.#root, absolute).split(sep).join('/');
  }
}

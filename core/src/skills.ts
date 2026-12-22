import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { SkillName, type Skill, type SkillSummary } from '@jarvos/schema';
import { Emitter } from './emitter.js';

/** Fehler durch einen ungültigen Namen oder einen fehlenden Skill. */
export class SkillsError extends Error {}

export const SKILL_FILE = 'SKILL.md';
/** Vermerkt im Ordner eines übernommenen Skills, aus welchem Katalog er stammt. */
const SOURCE_FILE = '.quelle';
/** Größte Zusatzdatei, die der Agent aus einem Skill lesen kann. */
const FILE_LIMIT = 256 * 1024;

interface Parsed {
  meta: Record<string, string>;
  body: string;
}

/**
 * Liest die Kopfzeilen einer `SKILL.md` (YAML zwischen `---`). Verstanden werden einfache
 * Schlüssel mit Wert, auch in Anführungszeichen, und mehrzeilige Werte mit `>` oder `|`.
 * Alles andere (Listen, verschachtelte Angaben) wird übersprungen.
 */
export function parseSkill(text: string): Parsed {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match?.[1]) return { meta: {}, body: text.trim() };
  const meta: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const entry = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(lines[i] ?? '');
    if (!entry?.[1]) continue;
    const key = entry[1];
    let value = (entry[2] ?? '').trim();
    if (value === '>' || value === '|' || value === '>-' || value === '|-') {
      const block: string[] = [];
      while (i + 1 < lines.length && /^(\s+|$)/.test(lines[i + 1] ?? '')) {
        i += 1;
        block.push((lines[i] ?? '').trim());
      }
      value = value.startsWith('>') ? block.filter(Boolean).join(' ') : block.join('\n').trim();
    } else if (/^(["']).*\1$/.test(value)) {
      value = value.slice(1, -1).replace(/\\"/g, '"');
    }
    meta[key] = value;
  }
  return { meta, body: text.slice(match[0].length).trim() };
}

/** Schreibt eine `SKILL.md` mit Name und Beschreibung im Kopf. */
export function formatSkill(name: string, description: string, body: string): string {
  const quoted = JSON.stringify(description.replace(/\s+/g, ' ').trim());
  return `---\nname: ${name}\ndescription: ${quoted}\n---\n\n${body.trim()}\n`;
}

/**
 * Die Skills des Agenten im offenen Agent-Skills-Format: je Skill ein Ordner mit einer
 * `SKILL.md` (Name und Beschreibung im Kopf, darunter die Anleitung) und auf Wunsch
 * weiteren Dateien. So lassen sich auch Skills von anderswo einfach hineinlegen.
 */
export class Skills {
  readonly #root: string;
  /** Meldet jede Änderung an einem Skill. */
  readonly changes = new Emitter();

  constructor(root: string) {
    this.#root = resolve(root);
    mkdirSync(this.#root, { recursive: true });
  }

  /** Alle gültigen Skills nach Namen; Ordner ohne `SKILL.md` oder Beschreibung fehlen. */
  list(): SkillSummary[] {
    return readdirSync(this.#root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && SkillName.safeParse(entry.name).success)
      .flatMap((entry) => {
        try {
          const { name, description, updatedAt, source } = this.read(entry.name);
          return [{ name, description, updatedAt, source }];
        } catch {
          return [];
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  read(name: string): Skill {
    const dir = this.#dir(name);
    const file = join(dir, SKILL_FILE);
    if (!existsSync(file)) throw new SkillsError(`Skill nicht gefunden: ${name}`);
    const { meta, body } = parseSkill(readFileSync(file, 'utf8'));
    const description = meta.description?.trim();
    if (!description) throw new SkillsError(`Skill ohne Beschreibung: ${name}`);
    const sourceFile = join(dir, SOURCE_FILE);
    return {
      name,
      description,
      body,
      files: this.#files(dir),
      updatedAt: statSync(file).mtime.toISOString(),
      source: existsSync(sourceFile) ? readFileSync(sourceFile, 'utf8').trim() : null,
    };
  }

  /** Liest eine weitere Datei eines Skills, etwa eine Vorlage oder ein Skript. */
  readFile(name: string, path: string): string {
    const dir = this.#dir(name);
    const file = resolve(dir, path);
    if (!file.startsWith(dir + sep))
      throw new SkillsError(`Pfad liegt außerhalb des Skills: ${path}`);
    if (!existsSync(file) || !statSync(file).isFile()) {
      throw new SkillsError(`Datei nicht gefunden: ${path}`);
    }
    if (statSync(file).size > FILE_LIMIT) throw new SkillsError(`Datei zu groß: ${path}`);
    return readFileSync(file, 'utf8');
  }

  attachmentFingerprints(name: string, files: readonly string[]): [string, string][] {
    const dir = this.#dir(name);
    return files.flatMap((path) => {
      const file = resolve(dir, path);
      if (!file.startsWith(dir + sep)) return [];
      const info = lstatSync(file, { throwIfNoEntry: false });
      if (!info?.isFile()) return [];
      const fingerprint =
        info.size <= FILE_LIMIT
          ? createHash('sha256').update(readFileSync(file)).digest('hex')
          : [info.size, info.mtimeMs, info.ctimeMs].join('/');
      return [[path, fingerprint]];
    });
  }

  /** Legt den Skill an oder ersetzt seine `SKILL.md` und `files`; weitere Dateien bleiben. */
  write(
    name: string,
    description: string,
    body: string,
    files: ReadonlyMap<string, Uint8Array> = new Map(),
  ): void {
    const dir = this.#dir(name);
    const targets = this.#targets(dir, files);
    mkdirSync(dir, { recursive: true });
    this.#store(targets);
    writeFileSync(join(dir, SKILL_FILE), formatSkill(name, description, body));
    this.changes.emit();
  }

  /**
   * Übernimmt einen ganzen Skill-Ordner aus einem Katalog und vermerkt die Quelle. Einen
   * eigenen Skill gleichen Namens überschreibt er nicht; einen aus derselben Quelle ersetzt er.
   */
  adopt(name: string, source: string, files: ReadonlyMap<string, Buffer>): void {
    const dir = this.#dir(name);
    if (existsSync(dir) && this.read(name).source !== source)
      throw new SkillsError(`Es gibt schon einen Skill namens ${name}.`);
    if (!files.has(SKILL_FILE)) throw new SkillsError(`${SKILL_FILE} fehlt.`);
    const targets = this.#targets(dir, files);
    rmSync(dir, { recursive: true, force: true });
    this.#store(targets);
    writeFileSync(join(dir, SOURCE_FILE), `${source}\n`);
    this.changes.emit();
  }

  delete(name: string): void {
    const dir = this.#dir(name);
    if (!existsSync(dir)) throw new SkillsError(`Skill nicht gefunden: ${name}`);
    rmSync(dir, { recursive: true });
    this.changes.emit();
  }

  #dir(name: string): string {
    if (!SkillName.safeParse(name).success) {
      throw new SkillsError(`Ungültiger Name: ${name} (Kleinbuchstaben, Ziffern und Bindestriche)`);
    }
    return join(this.#root, name);
  }

  /** Die Ziele der Dateien im Ordner des Skills; keines darf außerhalb liegen. */
  #targets(dir: string, files: ReadonlyMap<string, Uint8Array>): [string, Uint8Array][] {
    return [...files].map(([path, content]) => {
      const target = resolve(dir, path);
      if (!target.startsWith(dir + sep)) throw new SkillsError(`Ungültiger Pfad: ${path}`);
      return [target, content];
    });
  }

  #store(targets: readonly [string, Uint8Array][]): void {
    for (const [target, content] of targets) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  }

  #files(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true, recursive: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
      .filter((path) => path !== SKILL_FILE)
      .sort();
  }
}

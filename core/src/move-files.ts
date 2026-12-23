import { dirname } from 'node:path';

/** So viele Zeichen liest ein Durchgang; danach beginnt ein neuer mit frischem Kontext. */
export const ROUND_LENGTH = 150_000;
/**
 * So viele Zeichen zählen je Datei höchstens als Arbeit: Lange Texte sind fast immer
 * Gesprächsverläufe, und die sichtet der Helfer nur in Stichproben.
 */
const SAMPLE_LENGTH = 60_000;
/** So lange dauert ein Durchgang erfahrungsgemäß höchstens, und so lange das Zusammenführen. */
const ROUND_MINUTES = 5;
const MERGE_MINUTES = 2;

/** Eine übertragene Datei; `text` fehlt bei Dateien, die kein Text sind. */
export interface MoveFile {
  name: string;
  size: number;
  text: string | null;
}

/** Bis zu welchem Zeichen jeder Text gesichtet ist. */
export type Positions = Readonly<Record<string, number>>;

export function decode(data: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

const work = ({ text }: MoveFile) => Math.min(text?.length ?? 0, SAMPLE_LENGTH);
const sum = (files: readonly MoveFile[]) => files.reduce((total, file) => total + work(file), 0);

/** Die Texte, die noch nicht bis zum Ende gesichtet sind. */
export function unread(files: readonly MoveFile[], positions: Positions): MoveFile[] {
  return files.filter(({ name, text }) => text && (positions[name] ?? 0) < text.length);
}

/** Anteil der erledigten Arbeit, 0 bis 1. */
export function progressOf(files: readonly MoveFile[], positions: Positions): number {
  const total = sum(files);
  const seen = files.reduce(
    (done, file) =>
      file.text
        ? done + work(file) * Math.min(1, (positions[file.name] ?? 0) / file.text.length)
        : done,
    0,
  );
  return total ? seen / total : 1;
}

/** Wie lange das Sichten höchstens dauern dürfte, grob gerundet auf fünf Minuten. */
export function estimateMinutes(shares: readonly (readonly MoveFile[])[]): number {
  const longest = Math.max(0, ...shares.map(sum));
  const minutes = (longest / ROUND_LENGTH) * ROUND_MINUTES + MERGE_MINUTES;
  return Math.ceil(minutes / 5) * 5;
}

/**
 * Teilt die Dateien auf höchstens `helpers` gleich große Anteile auf. Was in einen Durchgang
 * passt, bleibt ganz. Ein Skill bleibt mit seinen Dateien zusammen, ebenso jeder andere
 * Ordner, solange er nicht allein mehr als seinen Anteil ausmacht.
 */
export function shareOut(files: readonly MoveFile[], helpers: number): MoveFile[][] {
  const total = sum(files);
  if (!files.length) return [];
  if (helpers < 2 || total <= ROUND_LENGTH) return [[...files]];
  const skills = files
    .filter(({ name }) => /(^|\/)SKILL\.md$/.test(name))
    .map(({ name }) => dirname(name));
  const units = new Map<string, MoveFile[]>();
  for (const file of files) {
    const folder =
      skills.find((dir) => dir !== '.' && file.name.startsWith(`${dir}/`)) ?? dirname(file.name);
    units.set(folder, [...(units.get(folder) ?? []), file]);
  }
  const pieces = [...units].flatMap(([folder, unit]) =>
    skills.includes(folder) || sum(unit) <= total / helpers ? [unit] : unit.map((file) => [file]),
  );
  const shares = Array.from({ length: helpers }, (): MoveFile[] => []);
  for (const piece of pieces.sort((a, b) => sum(b) - sum(a))) {
    const [lightest] = [...shares].sort((a, b) => sum(a) - sum(b));
    lightest?.push(...piece);
  }
  return shares.filter((share) => share.length > 0);
}

/** Stellen, an denen der bisherige Assistent etwas geschwärzt hat, z. B. `[REDACTED]`. */
const GAP = /\[redacted\b[^\]\n]{0,80}\]|<redacted\b[^>\n]{0,80}>|\*{3}redacted\*{3}/i;

/** Die Dateien mit geschwärzten Stellen. */
export function withGaps(files: readonly MoveFile[]): string[] {
  return files.filter(({ text }) => text && GAP.test(text)).map(({ name }) => name);
}

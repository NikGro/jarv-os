import { z } from 'zod';

/** Womit ein Programm in den Arbeitsplatz kam. */
export const ProgramSource = z.enum(['apt', 'pip', 'npm']);
export type ProgramSource = z.infer<typeof ProgramSource>;

/** Der Name eines Pakets; nie ein Pfad, eine Adresse oder eine Option. */
export const ProgramName = z
  .string()
  .max(214)
  .regex(/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.+-]*$/i);

/** Wofür ein Programm da ist, in einem Satz. */
export const ProgramPurpose = z.string().trim().min(3).max(200);

/** Mitgelieferte Programme, die die Oberfläche mit ihrem Zweck zeigt. */
export const SYSTEM_PROGRAMS = [
  'bash',
  'chromium',
  'curl',
  'git',
  'jq',
  'nodejs',
  'openssh-client',
  'poppler-utils',
  'python3',
  'ripgrep',
  'tesseract-ocr',
  'unzip',
] as const;
export type SystemProgram = (typeof SYSTEM_PROGRAMS)[number];

/** Ein nachinstalliertes Programm. */
export interface Program {
  source: ProgramSource;
  name: string;
  /** `null`, solange es nach einem Neustart noch wieder eingerichtet wird. */
  version: string | null;
  /** Kurzbeschreibung des Pakets, meist englisch. */
  summary: string;
  /** Was der Agent als Zweck eingetragen hat. */
  purpose: string | null;
}

/** Was im Arbeitsplatz installiert ist, direkt aus dem System gelesen. */
export interface Programs {
  system: { name: SystemProgram; version: string }[];
  installed: Program[];
}

/** Ein Treffer in den Debian-Paketquellen. */
export interface PackageHit {
  name: string;
  summary: string;
  installed: boolean;
}

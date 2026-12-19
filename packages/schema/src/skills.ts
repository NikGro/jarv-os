import { z } from 'zod';

/**
 * Name eines Skills nach dem offenen Agent-Skills-Format: Kleinbuchstaben, Ziffern und
 * einzelne Bindestriche, höchstens 64 Zeichen. Er ist zugleich der Ordnername.
 */
export const SkillName = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Kleinbuchstaben, Ziffern und Bindestriche');

/** Wann der Skill passt; daran entscheidet der Agent, ob er ihn liest. */
export const SkillDescription = z.string().trim().min(1).max(1024);

/** Größe der Anleitung in `SKILL.md`. */
export const SKILL_BODY_LIMIT = 100_000;

/** Ein Skill in der Übersicht. */
export interface SkillSummary {
  name: string;
  description: string;
  updatedAt: string;
  /** Der Katalog, aus dem der Skill übernommen wurde, etwa `anthropics/skills`. */
  source: string | null;
}

/** Ein Skill mit Anleitung und den übrigen Dateien seines Ordners (Skripte, Vorlagen …). */
export interface Skill extends SkillSummary {
  body: string;
  files: string[];
}

/**
 * Woher ein Werkzeug kommt: aus Jarv-OS selbst, eingebaut in Claude Code (Websuche) oder aus
 * der Werkzeug-Sammlung `tools/` im Repository.
 */
export type ToolSource = 'jarvos' | 'claude' | 'collection';

/** Ein Werkzeug des Agenten, wie es die Oberfläche zeigt. */
export interface ToolInfo {
  name: string;
  source: ToolSource;
}

/** Ein Katalog mit Skills im Agent-Skills-Format: ein GitHub-Repository wie `anthropics/skills`. */
export const CatalogSource = z.string().regex(/^[\w.-]+\/[\w.-]+$/);

/**
 * Ein Skill im Katalog. `adopted`: schon übernommen; `taken`: ein eigener Skill trägt
 * denselben Namen.
 */
export interface CatalogSkill {
  source: string;
  name: string;
  description: string;
  /** Die Lizenzangabe aus dem Kopf der `SKILL.md`, falls vorhanden. */
  license: string;
  state: 'available' | 'adopted' | 'taken';
}

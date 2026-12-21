import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createId, type ApprovalGrant, type Decision, type Pillar } from '@jarvos/schema';
import { Emitter } from './emitter.js';
import { readJson, writeJson } from './sealed.js';

/**
 * Die festen Wissensbereiche, die in jedem Gespräch komplett mitgeladen werden. Den
 * Charakter gibt es einmal für alle als Datei; Wissen über den Nutzer und seine Regeln je
 * Person als eine Datei in ihrem Ordner.
 */
export const pillars = {
  character: { file: 'charakter.md', limit: 2000 },
  memory: { file: 'MEMORY.md', limit: 2500 },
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
    if (pillar === 'rules' && person)
      return this.decisions(person)
        .map((decision) => decision.text)
        .join('\n');
    const path = this.#path(pillar, person);
    return path && existsSync(path) ? readFileSync(path, 'utf8') : '';
  }

  write(pillar: Pillar, content: string, person: string | null = null): void {
    if (pillar === 'rules' && person && existsSync(this.#decisionPath(person)))
      throw new LimitError('Entscheidungen werden einzeln geändert.');
    const path = this.#path(pillar, person);
    if (!path) throw new LimitError('Ohne Person gibt es diesen Bereich nicht.');
    const { limit } = pillars[pillar];
    const text = content.trim();
    if (text.length > limit) {
      throw new LimitError(
        `Zu lang: ${String(text.length)} von ${String(limit)} Zeichen. Bitte verdichten oder Details auslagern.`,
      );
    }
    const temporary = `${path}.neu`;
    writeFileSync(temporary, text, { mode: 0o600 });
    renameSync(temporary, path);
    this.changes.emit();
  }

  async editWithinLimit(
    pillar: Exclude<Pillar, 'rules'>,
    replacement: string,
    before: string | undefined,
    person: string | null,
    compact: (content: string, limit: number) => Promise<string>,
  ) {
    const original = this.read(pillar, person);
    const next = this.#edited(original.trim(), replacement, before);
    const limit = pillars[pillar].limit;
    if (next.length <= limit) {
      this.write(pillar, next, person);
      return;
    }
    const condensed = await compact(next, limit);
    if (this.read(pillar, person) !== original)
      throw new LimitError('Inzwischen geändert. Bitte erneut lesen.');
    if (!condensed.trim() || condensed.length > limit)
      throw new LimitError('Verdichtung fehlgeschlagen.');
    const path = this.#path(pillar, person);
    if (!path) throw new LimitError('Ohne Person gibt es diesen Bereich nicht.');
    writeFileSync(path + '.vor-verdichtung', original, { mode: 0o600 });
    this.write(pillar, condensed, person);
  }
  /** Ändert einen eindeutig gefundenen Eintrag aus vollständigen Zeilen oder hängt neue Zeilen an. */
  edit(
    pillar: Exclude<Pillar, 'rules'>,
    replacement: string,
    before: string | undefined,
    person: string | null,
  ): void {
    this.write(pillar, this.#edited(this.read(pillar, person).trim(), replacement, before), person);
  }
  #edited(current: string, replacement: string, before: string | undefined) {
    const fragment = before?.trim();
    if (before !== undefined && !fragment) throw new LimitError('Der bisherige Eintrag fehlt.');
    if (!fragment) {
      return [current, replacement.trim()].filter(Boolean).join('\n\n');
    }

    const wrapped = '\n' + current + '\n';
    const block = '\n' + fragment + '\n';
    const start = wrapped.indexOf(block);
    if (start < 0 || wrapped.indexOf(block, start + 1) >= 0)
      throw new LimitError('Der bisherige Eintrag kommt nicht genau einmal vor.');
    const end = start + block.length - 1;
    const next =
      wrapped.slice(0, start) +
      (replacement.trim() ? '\n' + replacement.trim() : '') +
      wrapped.slice(end);
    return next.trim();
  }

  /** Auslastung für die Anzeige im Prompt, z. B. „2.410 / 3.000“. */
  usage(pillar: Pillar, person: string | null = null): { used: number; limit: number } {
    return { used: this.read(pillar, person).length, limit: pillars[pillar].limit };
  }

  decisions(person: string, now = Date.now()): Decision[] {
    return this.#allDecisions(person).filter(
      ({ until }) => until === null || Date.parse(until) > now,
    );
  }

  grant(person: string, grant: ApprovalGrant) {
    const rows = this.#allDecisions(person).filter((d) => d.grant !== grant.risk);
    rows.push({
      id: createId(),
      category: 'Freigaben',
      grant: grant.risk,
      until: grant.until,
      text: 'Command approval · ' + grant.risk,
    });
    writeJson(this.#decisionPath(person), rows);
    this.changes.emit();
  }
  addDecision(person: string, decision: Omit<Decision, 'id' | 'grant'>): void {
    if (decision.until && Date.parse(decision.until) <= Date.now())
      throw new LimitError(
        'Der Zeitpunkt für das Ende der Entscheidung liegt in der Vergangenheit.',
      );
    const decisions = this.#allDecisions(person);
    const existing = decisions.find((item) => !item.grant && item.text === decision.text);
    const category =
      decisions.find(
        (item) => item.category.toLocaleLowerCase() === decision.category.toLocaleLowerCase(),
      )?.category ?? decision.category;
    if (existing) Object.assign(existing, decision, { category });
    else decisions.push({ ...decision, category, id: createId() });
    writeJson(this.#decisionPath(person), decisions);
    this.changes.emit();
  }

  deleteDecision(person: string, id: string): void {
    const decisions = this.#allDecisions(person);
    const remaining = decisions.filter((decision) => decision.id !== id);
    if (remaining.length === decisions.length) throw new LimitError('Entscheidung nicht gefunden.');
    writeJson(this.#decisionPath(person), remaining);
    this.changes.emit();
  }

  #allDecisions(person: string): Decision[] {
    const saved = readJson<Decision[] | null>(this.#decisionPath(person), null);
    if (saved) return saved;
    const legacy = this.#path('rules', person);
    const text = legacy && existsSync(legacy) ? readFileSync(legacy, 'utf8') : '';
    return text
      .split(/\r?\n/)
      .map((line, index) => ({
        id: `legacy-${String(index)}`,
        category: 'Allgemein',
        text: line.trim(),
        until: null,
      }))
      .filter((decision) => decision.text);
  }

  #decisionPath(person: string): string {
    if (!PERSON_ID.test(person)) throw new LimitError('Ungültiges Konto.');
    return join(this.#dir, pillars.rules.dir, `${person}.json`);
  }

  /** Vergisst alles über eine Person, deren Konto entfernt wurde. */
  forget(person: string): void {
    if (PERSON_ID.test(person)) rmSync(this.#decisionPath(person), { force: true });
    for (const pillar of PERSONAL) {
      const path = this.#path(pillar, person);
      if (path) {
        rmSync(path, { force: true });
        rmSync(path + '.vor-verdichtung', { force: true });
      }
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
    if (pillar === 'character' || pillar === 'memory') return join(this.#dir, pillars[pillar].file);
    if (!person || !PERSON_ID.test(person)) return null;
    return join(this.#dir, pillars[pillar].dir, `${person}.md`);
  }
}

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createId, type ApprovalGrant, type Decision, type Pillar } from '@jarvos/schema';
import type { LegacyPerson } from './access.js';
import { Emitter } from './emitter.js';
import { readJson, writeJson } from './sealed.js';

/** Die festen Wissensbereiche, die in jedem Gespräch komplett mitgeladen werden. */
export const pillars = {
  character: { file: 'charakter.md', limit: 2000 },
  memory: { file: 'MEMORY.md', limit: 2500 },
  user: { file: 'nutzer.md', limit: 3000 },
} as const satisfies Record<Pillar, { file: string; limit: number }>;

/** Endung der Sicherung, bevor ein voller Bereich verdichtet wird. */
const BACKUP = '.vor-verdichtung';

export class LimitError extends Error {}

const defaultCharacter = [
  'Freundlich, direkt und hilfsbereit. Duzt den Nutzer.',
  'Fasst sich kurz und kommt auf den Punkt.',
  'Erledigt Dinge lieber selbst, statt nur zu erklären, wie es geht.',
].join('\n');

/**
 * Charakter, Wissen über die Person und Memory als Markdown-Dateien mit festen
 * Zeichenlimits, dazu die Liste der Entscheidungen. Ist ein Limit erreicht, schlägt das
 * Schreiben fehl. Es wird nie still gekürzt.
 */
export class Knowledge {
  readonly #dir: string;
  /** Meldet jede gespeicherte Änderung. */
  readonly changes = new Emitter();

  constructor(dir: string) {
    this.#dir = dir;
    mkdirSync(dir, { recursive: true });
    const character = join(dir, pillars.character.file);
    if (!existsSync(character)) writeFileSync(character, defaultCharacter);
  }

  read(pillar: Pillar): string {
    const path = this.#path(pillar);
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  }

  write(pillar: Pillar, content: string): void {
    const { limit } = pillars[pillar];
    const text = content.trim();
    if (text.length > limit) {
      throw new LimitError(
        `Zu lang: ${String(text.length)} von ${String(limit)} Zeichen. Bitte verdichten oder Details auslagern.`,
      );
    }
    this.#replace(pillar, text);
  }

  async editWithinLimit(
    pillar: Pillar,
    replacement: string,
    before: string | undefined,
    compact: (content: string, limit: number) => Promise<string>,
  ) {
    const original = this.read(pillar);
    const next = this.#edited(original.trim(), replacement, before);
    const limit = pillars[pillar].limit;
    if (next.length <= limit) {
      this.write(pillar, next);
      return;
    }
    const condensed = await compact(next, limit);
    if (this.read(pillar) !== original)
      throw new LimitError('Inzwischen geändert. Bitte erneut lesen.');
    if (!condensed.trim() || condensed.length > limit)
      throw new LimitError('Verdichtung fehlgeschlagen.');
    writeFileSync(this.#path(pillar) + BACKUP, original, { mode: 0o600 });
    this.write(pillar, condensed);
  }
  /** Ändert einen eindeutig gefundenen Eintrag aus vollständigen Zeilen oder hängt neue Zeilen an. */
  edit(pillar: Pillar, replacement: string, before: string | undefined): void {
    this.write(pillar, this.#edited(this.read(pillar).trim(), replacement, before));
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
  usage(pillar: Pillar): { used: number; limit: number } {
    return { used: this.read(pillar).length, limit: pillars[pillar].limit };
  }

  decisions(now = Date.now()): Decision[] {
    return this.#allDecisions().filter(({ until }) => until === null || Date.parse(until) > now);
  }

  /** Die geltenden Entscheidungen als Text für Agent und Wächter, eine je Zeile. */
  rules(): string {
    return this.decisions()
      .map(({ text }) => text)
      .join('\n');
  }

  grant(grant: ApprovalGrant) {
    const rows = this.#allDecisions().filter((d) => d.grant !== grant.risk);
    rows.push({
      id: createId(),
      category: 'Freigaben',
      grant: grant.risk,
      until: grant.until,
      text: 'Command approval · ' + grant.risk,
    });
    writeJson(this.#decisionPath, rows);
    this.changes.emit();
  }
  addDecision(decision: Omit<Decision, 'id' | 'grant'>): void {
    if (decision.until && Date.parse(decision.until) <= Date.now())
      throw new LimitError(
        'Der Zeitpunkt für das Ende der Entscheidung liegt in der Vergangenheit.',
      );
    const decisions = this.#allDecisions();
    const existing = decisions.find((item) => !item.grant && item.text === decision.text);
    const category =
      decisions.find(
        (item) => item.category.toLocaleLowerCase() === decision.category.toLocaleLowerCase(),
      )?.category ?? decision.category;
    if (existing) Object.assign(existing, decision, { category });
    else decisions.push({ ...decision, category, id: createId() });
    writeJson(this.#decisionPath, decisions);
    this.changes.emit();
  }

  deleteDecision(id: string): void {
    const decisions = this.#allDecisions();
    const remaining = decisions.filter((decision) => decision.id !== id);
    if (remaining.length === decisions.length) throw new LimitError('Entscheidung nicht gefunden.');
    writeJson(this.#decisionPath, remaining);
    this.changes.emit();
  }

  #allDecisions(): Decision[] {
    return readJson<Decision[]>(this.#decisionPath, []);
  }

  get #decisionPath(): string {
    return join(this.#dir, 'entscheidungen.json');
  }

  /**
   * Übernimmt einmalig, was eine frühere Version je Person abgelegt hat: Nutzerwissen,
   * Regeln und die Angaben aus dem Profil.
   */
  adopt({ id, profile }: LegacyPerson): void {
    const move = (from: string, to: string) => {
      if (existsSync(from) && !existsSync(to)) renameSync(from, to);
    };
    const user = join(this.#dir, 'nutzer', `${id}.md`);
    move(user, this.#path('user'));
    move(user + BACKUP, this.#path('user') + BACKUP);
    move(join(this.#dir, 'regeln', `${id}.json`), this.#decisionPath);
    const rules = join(this.#dir, 'regeln', `${id}.md`);
    if (existsSync(rules)) {
      const lines = readFileSync(rules, 'utf8').split(/\r?\n/);
      const texts = lines.map((line) => line.trim()).filter(Boolean);
      if (!existsSync(this.#decisionPath))
        writeJson(
          this.#decisionPath,
          texts.map((text) => ({ id: createId(), category: 'Allgemein', text, until: null })),
        );
      rmSync(rules);
    }
    const known = this.read('user');
    const facts = [
      ['Name', [profile?.firstName, profile?.lastName].filter(Boolean).join(' ')],
      ['Geburtstag', profile?.birthday],
      ['Wohnort', profile?.home?.label],
    ].flatMap(([label, value]) =>
      value && !known.includes(value) ? [`${String(label)}: ${value}`] : [],
    );
    // Das Limit greift erst bei der nächsten Änderung; so geht hier nichts verloren.
    if (facts.length) this.#replace('user', [facts.join('\n'), known].filter(Boolean).join('\n\n'));
    for (const old of ['nutzer', 'regeln'].map((name) => join(this.#dir, name)))
      if (existsSync(old) && !readdirSync(old).length) rmdirSync(old);
  }

  #replace(pillar: Pillar, text: string): void {
    const path = this.#path(pillar);
    const temporary = `${path}.neu`;
    writeFileSync(temporary, text, { mode: 0o600 });
    renameSync(temporary, path);
    this.changes.emit();
  }

  #path(pillar: Pillar): string {
    return join(this.#dir, pillars[pillar].file);
  }
}

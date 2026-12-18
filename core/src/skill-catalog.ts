import { SkillName, type CatalogSkill } from '@jarvos/schema';
import { parseSkill, SKILL_FILE, type Skills } from './skills.js';

/** Fehler beim Katalog, deren Text der Nutzer sehen darf. */
export class CatalogError extends Error {}

/** Ein Katalog: ein GitHub-Repository mit je einem Ordner pro Skill unter `path`. */
export interface CatalogSourceConfig {
  repo: string;
  branch: string;
  path: string;
}

/**
 * Die gepflegten Kataloge im offenen Agent-Skills-Format, die Jarv-OS anbietet: die
 * Beispiel-Skills von Anthropic und die kuratierten Skills von OpenAI.
 */
export const CATALOG_SOURCES: readonly CatalogSourceConfig[] = [
  { repo: 'anthropics/skills', branch: 'main', path: 'skills' },
  { repo: 'openai/skills', branch: 'main', path: 'skills/.curated' },
];

/** So lange gilt die gelesene Übersicht eines Katalogs. */
const INDEX_TTL_MS = 6 * 3600_000;
/** Grenzen für einen übernommenen Skill. */
const MAX_FILES = 200;
const MAX_BYTES = 10 * 1024 * 1024;

interface TreeEntry {
  path: string;
  type: 'blob' | 'tree' | 'commit';
  size?: number;
}

interface Entry {
  name: string;
  description: string;
  license: string;
  body: string;
  /** Pfade der Dateien relativ zum Ordner des Skills. */
  files: { path: string; size: number }[];
}

/** Die Skills eines Katalogs nach Namen. */
type Index = Map<string, Entry>;

async function fetchOk(url: string, accept?: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'user-agent': 'jarv-os', ...(accept ? { accept } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new CatalogError('Der Katalog ist gerade nicht erreichbar.');
  }
  if (!response.ok) throw new CatalogError(`Der Katalog antwortet mit ${String(response.status)}.`);
  return response;
}

/**
 * Skill-Kataloge auf GitHub. Die Übersicht kommt aus dem Dateibaum des Repositorys (eine
 * Anfrage an die GitHub-API je Katalog) und den `SKILL.md`-Dateien; übernommen wird ein Skill
 * nur auf ausdrücklichen Wunsch, dann mit allen Dateien seines Ordners.
 */
export class SkillCatalog {
  readonly #indexes = new Map<string, { at: number; index: Promise<Index> }>();

  constructor(
    private readonly skills: Skills,
    private readonly sources: readonly CatalogSourceConfig[] = CATALOG_SOURCES,
  ) {}

  /** Alle Skills aller Kataloge; ein nicht erreichbarer Katalog fehlt. */
  async list(): Promise<CatalogSkill[]> {
    const own = new Map(this.skills.list().map((skill) => [skill.name, skill.source]));
    const results = await Promise.allSettled(
      this.sources.map(async (source) => ({ source, index: await this.#index(source) })),
    );
    const fulfilled = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    if (!fulfilled.length && this.sources.length)
      throw new CatalogError('Die Kataloge sind gerade nicht erreichbar.');
    return fulfilled.flatMap(({ source, index }) =>
      [...index.values()].map(({ name, description, license }) => {
        const installed = own.get(name);
        return {
          source: source.repo,
          name,
          description,
          license,
          state:
            installed === undefined ? 'available' : installed === source.repo ? 'adopted' : 'taken',
        };
      }),
    );
  }

  /** Die Anleitung eines Skills im Katalog, zum Lesen vor dem Übernehmen. */
  async read(repo: string, name: string): Promise<string> {
    return (await this.#entry(repo, name)).entry.body;
  }

  /** Übernimmt einen Skill mit allen Dateien; ein schon übernommener wird aktualisiert. */
  async adopt(repo: string, name: string): Promise<void> {
    const { source, entry } = await this.#entry(repo, name);
    if (entry.files.length > MAX_FILES) throw new CatalogError('Der Skill hat zu viele Dateien.');
    if (entry.files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES)
      throw new CatalogError('Der Skill ist zu groß.');
    const files = new Map(
      await Promise.all(
        entry.files.map(
          async ({ path }) =>
            [
              path,
              Buffer.from(await (await fetchOk(this.#raw(source, name, path))).arrayBuffer()),
            ] as const,
        ),
      ),
    );
    this.skills.adopt(name, source.repo, files);
  }

  async #entry(repo: string, name: string) {
    const source = this.sources.find((s) => s.repo === repo);
    if (!source) throw new CatalogError(`Unbekannter Katalog: ${repo}`);
    const entry = (await this.#index(source)).get(name);
    if (!entry) throw new CatalogError(`Den Skill ${name} gibt es im Katalog nicht.`);
    return { source, entry };
  }

  #raw(source: CatalogSourceConfig, name: string, path: string): string {
    const file = [source.path, name, path].map(encodeURIComponent).join('/').replaceAll('%2F', '/');
    return `https://raw.githubusercontent.com/${source.repo}/${source.branch}/${file}`;
  }

  /** Die Übersicht eines Katalogs, höchstens sechs Stunden alt; ein Fehler wird nicht gemerkt. */
  #index(source: CatalogSourceConfig): Promise<Index> {
    const cached = this.#indexes.get(source.repo);
    if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.index;
    const index = this.#load(source);
    this.#indexes.set(source.repo, { at: Date.now(), index });
    void index.catch(() => this.#indexes.delete(source.repo));
    return index;
  }

  async #load(source: CatalogSourceConfig): Promise<Index> {
    const tree = (await (
      await fetchOk(
        `https://api.github.com/repos/${source.repo}/git/trees/${source.branch}?recursive=1`,
        'application/vnd.github+json',
      )
    ).json()) as { tree: TreeEntry[] };
    const prefix = `${source.path}/`;
    const folders = new Map<string, { path: string; size: number }[]>();
    for (const item of tree.tree) {
      if (item.type !== 'blob' || !item.path.startsWith(prefix)) continue;
      const [name = '', ...rest] = item.path.slice(prefix.length).split('/');
      if (!rest.length || !SkillName.safeParse(name).success) continue;
      folders.set(name, [
        ...(folders.get(name) ?? []),
        { path: rest.join('/'), size: item.size ?? 0 },
      ]);
    }
    const entries = await Promise.all(
      [...folders]
        .filter(([, files]) => files.some((file) => file.path === SKILL_FILE))
        .map(async ([name, files]): Promise<Entry | null> => {
          const text = await (await fetchOk(this.#raw(source, name, SKILL_FILE))).text();
          const { meta, body } = parseSkill(text);
          const description = meta.description?.trim();
          if (!description) return null;
          return { name, description, license: meta.license?.trim() ?? '', body, files };
        }),
    );
    return new Map(entries.flatMap((entry) => (entry ? [[entry.name, entry]] : [])));
  }
}

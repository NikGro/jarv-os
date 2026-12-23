import { execFile } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  ProgramName,
  SYSTEM_PROGRAMS,
  type PackageHit,
  type Program,
  type Programs,
  type ProgramSource,
} from '@jarvos/schema';

const exec = promisify(execFile);
const run = async (command: string, args: string[], timeout = 30_000): Promise<string> =>
  (await exec(command, args, { timeout, maxBuffer: 32 * 1024 * 1024 })).stdout;

/** Welche Pakete das Abbild selbst mitbringt (siehe Dockerfile). */
const BASE_PACKAGES = '/usr/local/share/jarvos/base-packages';
/** Nach einem Fehlschlag, meist ohne Netz, versucht es die Wiederherstellung so oft erneut. */
const RETRY_MS = 30 * 60_000;
/** So lange nach der letzten Änderung an den Paketen wird die Liste gemerkt. */
const SETTLE_MS = 2000;
const HIT_LIMIT = 40;
const INSTALL_MS = 20 * 60_000;

/** Was mit pip im Zuhause liegt, ohne mitgezogene Abhängigkeiten. */
const PIP_LIST = `
import importlib.metadata, json, re, site
norm = lambda name: re.sub(r'[-_.]+', '-', name).lower()
found = {norm(d.metadata['Name']): d for d in importlib.metadata.distributions(path=[site.getusersitepackages()])}
needed = {norm(re.match(r'[\\w.-]+', r).group()) for d in found.values() for r in d.requires or [] if 'extra ==' not in r}
print(json.dumps([[d.metadata['Name'], d.version, d.metadata['Summary'] or ''] for n, d in found.items() if n not in needed]))`;

interface State {
  /** Mit apt nachinstallierte Pakete; sie kommen nach einem neuen Abbild wieder. */
  apt: string[];
  /** Zweck je `quelle:name`. */
  purposes: Record<string, string>;
}

/**
 * Die Programme im Arbeitsplatz. Was da ist, steht im System selbst; gemerkt werden nur die
 * Liste der nachinstallierten Debian-Pakete, denn das System entsteht bei jedem Start neu aus
 * dem Abbild, und der Zweck, den der Agent einträgt. Pip und npm installieren ins Zuhause und
 * bleiben ohnehin.
 */
export class ProgramStore {
  readonly #dir: string;
  readonly #file: string;
  readonly #npm: string;
  #state: State = { apt: [], purposes: {} };
  /** Gemerkte Pakete, die gerade noch fehlen. */
  #missing: string[] = [];
  #base: ReadonlySet<string> | null = null;
  #stopping = false;
  readonly #stops: (() => void)[] = [];

  constructor(home: string) {
    this.#dir = join(home, '.jarvos');
    this.#file = join(this.#dir, 'programs.json');
    this.#npm = join(home, '.local', 'lib', 'node_modules');
  }

  /** Spielt gemerkte Pakete wieder ein und merkt sich danach jede Änderung. */
  async start(): Promise<void> {
    await this.#load();
    if (!existsSync(BASE_PACKAGES)) return;
    this.#base = new Set((await readFile(BASE_PACKAGES, 'utf8')).split('\n').filter(Boolean));
    await this.#prepare();
    const installed = new Set(await this.#manual());
    this.#missing = this.#state.apt.filter((name) => !installed.has(name));
    this.#observe();
    await this.#restore();
  }

  stop(): void {
    this.#stopping = true;
    for (const stop of this.#stops.splice(0)) stop();
  }

  async #load(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(this.#file, 'utf8')) as Partial<State>;
      this.#state = {
        apt: (saved.apt ?? []).filter((name) => ProgramName.safeParse(name).success),
        purposes: saved.purposes ?? {},
      };
    } catch {
      this.#state = { apt: [], purposes: {} };
    }
  }

  async #save(): Promise<void> {
    await mkdir(this.#dir, { recursive: true });
    await writeFile(this.#file, JSON.stringify(this.#state, null, 2));
  }

  /** Paketlisten und geladene Pakete liegen im Zuhause, so geht es nach dem Neustart ohne Netz. */
  async #prepare(): Promise<void> {
    for (const name of ['lists', 'archives'])
      await mkdir(join(this.#dir, 'apt', name, 'partial'), { recursive: true });
  }

  #install(names: string[]): Promise<string> {
    return run('sudo', ['apt-get', 'install', '-y', '--', ...names], INSTALL_MS);
  }

  async #restore(): Promise<void> {
    if (!this.#missing.length || this.#stopping) return;
    try {
      await this.#install(this.#missing);
      this.#missing = [];
    } catch {
      await run('sudo', ['apt-get', 'update'], INSTALL_MS).catch(() => undefined);
      // Einzeln, damit ein Paket, das es nicht mehr gibt, die anderen nicht aufhält.
      for (const name of [...this.#missing]) {
        await this.#install([name]).then(
          () => {
            this.#missing = this.#missing.filter((other) => other !== name);
          },
          () => undefined,
        );
      }
    }
    if (this.#missing.length) {
      console.warn(`Noch nicht wieder eingerichtet: ${this.#missing.join(', ')}`);
      const timer = setTimeout(() => void this.#restore(), RETRY_MS).unref();
      this.#stops.push(() => {
        clearTimeout(timer);
      });
    }
  }

  #observe(): void {
    let timer: NodeJS.Timeout | undefined;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.#remember().catch(console.warn);
      }, SETTLE_MS).unref();
    };
    for (const dir of ['/var/lib/dpkg', '/var/lib/apt']) {
      const watcher = watch(dir, changed);
      this.#stops.push(() => {
        watcher.close();
      });
    }
    this.#stops.push(() => {
      clearTimeout(timer);
    });
  }

  /** Ausdrücklich installierte Pakete, die nicht schon zum Abbild gehören. */
  async #manual(): Promise<string[]> {
    if (!this.#base) return [];
    const names = (await run('apt-mark', ['showmanual'])).split('\n').filter(Boolean);
    return names.filter((name) => !this.#base?.has(name));
  }

  async #remember(): Promise<void> {
    const apt = [...new Set([...(await this.#manual()), ...this.#missing])].sort();
    if (apt.join() === this.#state.apt.join()) return;
    this.#state.apt = apt;
    await this.#save();
  }

  async #packages(names: readonly string[]): Promise<Map<string, [string, string]>> {
    if (!names.length) return new Map();
    const format = '${Package}\\t${db:Status-Status}\\t${Version}\\t${binary:Summary}\\n';
    // Fehlt eines der Pakete, endet dpkg-query mit Fehler, nennt die übrigen aber trotzdem.
    const output = await run('dpkg-query', ['-W', `-f=${format}`, '--', ...names]).catch(
      (error: unknown) => (error as { stdout?: string }).stdout ?? '',
    );
    return new Map(
      output
        .split('\n')
        .map((line) => line.split('\t'))
        .filter(([, status]) => status === 'installed')
        .map(([name = '', , version = '', summary = '']) => [name, [version, summary]]),
    );
  }

  async #npmPackages(): Promise<[string, string, string][]> {
    const list = (dir: string) => readdir(dir).catch(() => []);
    const names = (await list(this.#npm)).filter((name) => !name.startsWith('.'));
    const all = await Promise.all(
      names.map(async (name) =>
        name.startsWith('@')
          ? (await list(join(this.#npm, name))).map((child) => `${name}/${child}`)
          : [name],
      ),
    );
    const read = all.flat().map(async (name): Promise<[string, string, string][]> => {
      try {
        const text = await readFile(join(this.#npm, name, 'package.json'), 'utf8');
        const { version, description } = JSON.parse(text) as Record<string, unknown>;
        return [
          [
            name,
            typeof version === 'string' ? version : '',
            typeof description === 'string' ? description : '',
          ],
        ];
      } catch {
        return [];
      }
    });
    return (await Promise.all(read)).flat();
  }

  async list(): Promise<Programs> {
    const [manual, system, pip, npm] = await Promise.all([
      this.#manual(),
      this.#packages(SYSTEM_PROGRAMS),
      run('python3', ['-c', PIP_LIST])
        .then((output) => JSON.parse(output) as [string, string, string][])
        .catch(() => []),
      this.#npmPackages(),
    ]);
    const apt = await this.#packages(manual);
    const program = (
      source: ProgramSource,
      name: string,
      version: string | null,
      summary: string,
    ): Program => ({
      source,
      name,
      version,
      summary: summary.slice(0, 200),
      purpose: this.#state.purposes[`${source}:${name}`] ?? null,
    });
    return {
      system: SYSTEM_PROGRAMS.flatMap((name) => {
        const version = name === 'nodejs' ? process.versions.node : system.get(name)?.[0];
        return version ? [{ name, version }] : [];
      }),
      installed: [
        ...[...apt].map(([name, [version, summary]]) => program('apt', name, version, summary)),
        ...this.#missing.map((name) => program('apt', name, null, '')),
        ...pip.map(([name, version, summary]) => program('pip', name, version, summary)),
        ...npm.map(([name, version, summary]) => program('npm', name, version, summary)),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async describe(source: ProgramSource, name: string, purpose: string): Promise<void> {
    this.#state.purposes[`${source}:${name}`] = purpose;
    await this.#save();
  }

  /** Sucht in den Debian-Paketquellen; genaue Namen stehen vorn. */
  async search(query: string): Promise<PackageHit[]> {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || !this.#base) return [];
    const patterns = words.map((word) => word.replace(/[^\w-]/g, '\\$&'));
    const search = async () =>
      (await run('apt-cache', ['search', '--', ...patterns])).split('\n').filter(Boolean);
    let lines = await search();
    if (!lines.length && !(await this.#hasLists())) {
      await run('sudo', ['apt-get', 'update'], 100_000);
      lines = await search();
    }
    const joined = words.join('-');
    const rank = (name: string) =>
      name === joined ? 0 : name.startsWith(joined) ? 1 : name.includes(joined) ? 2 : 3;
    const hits = lines
      .map((line) => {
        const at = line.indexOf(' - ');
        return { name: line.slice(0, at), summary: line.slice(at + 3) };
      })
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.length - b.name.length)
      .slice(0, HIT_LIMIT);
    const installed = await this.#packages(hits.map(({ name }) => name));
    return hits.map((hit) => ({ ...hit, installed: installed.has(hit.name) }));
  }

  async #hasLists(): Promise<boolean> {
    const files = await readdir(join(this.#dir, 'apt', 'lists')).catch(() => []);
    return files.some((name) => name.endsWith('_Packages') || name.includes('_Packages.'));
  }

  /** Entfernt alles Nachinstallierte, bevor das Zuhause beim Zurücksetzen geleert wird. */
  async clear(): Promise<void> {
    const names = await this.#manual();
    if (names.length)
      await run('sudo', ['apt-get', 'purge', '-y', '--autoremove', '--', ...names], INSTALL_MS);
    if (this.#base) await run('sudo', ['rm', '-rf', '--', this.#dir]);
    this.#missing = [];
  }

  /** Nach dem Leeren des Zuhauses wieder bereit. */
  async reopen(): Promise<void> {
    await this.#load();
    if (this.#base) await this.#prepare();
  }
}

import { constants, type ReadStream } from 'node:fs';
import { realpath, mkdir, open, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { WORKSPACE_TEXT_LIMIT, type WorkspaceEntry, type WorkspaceFile } from '@jarvos/schema';

/** Fehler, deren Text der Nutzer sehen darf. */
export class FilesError extends Error {}

/**
 * Dateien im Zuhause des Arbeitsplatzes. Pfade sind relativ zum Zuhause und dürfen es nicht
 * verlassen; Befehle des Agenten erreichen ohnehin alles, was der Nutzer `jarv` darf, die
 * Grenze hält nur die Dateiansicht übersichtlich.
 */
export class HomeFiles {
  constructor(readonly root: string) {}

  resolve(path: string): string {
    const full = normalize(join(this.root, path));
    if (full !== this.root && !full.startsWith(this.root + sep)) {
      throw new FilesError(`Pfad außerhalb des Zuhauses: ${path}`);
    }
    return full;
  }

  #relative(full: string): string {
    return relative(this.root, full).split(sep).join('/');
  }

  async list(path = ''): Promise<WorkspaceEntry[]> {
    const dir = this.resolve(path);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      throw new FilesError(`Ordner nicht gefunden: ${path || '/'}`);
    }
    const entries = await Promise.all(
      names.map(async (name): Promise<WorkspaceEntry | null> => {
        const full = join(dir, name);
        try {
          const info = await stat(full);
          return {
            name,
            path: this.#relative(full),
            type: info.isDirectory() ? 'folder' : 'file',
            size: info.isDirectory() ? 0 : info.size,
            modifiedAt: info.mtime.toISOString(),
          };
        } catch {
          // Kaputte Verknüpfungen und Dateien, die gerade verschwinden, fehlen einfach.
          return null;
        }
      }),
    );
    return entries
      .filter((e): e is WorkspaceEntry => e !== null)
      .sort((a, b) =>
        a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1,
      );
  }

  async read(path: string): Promise<WorkspaceFile> {
    const full = this.resolve(path);
    const { handle, info } = await this.#openFile(path);
    try {
      const result = { path: this.#relative(full), size: info.size };
      if (info.size > WORKSPACE_TEXT_LIMIT) {
        return { ...result, content: null, binary: false, tooLarge: true };
      }
      const bytes = Buffer.alloc(info.size);
      let offset = 0;
      while (offset < info.size) {
        const { bytesRead } = await handle.read(bytes, offset, info.size - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      const buffer = bytes.subarray(0, offset);
      // Ein Nullbyte am Anfang verrät fast immer eine Binärdatei.
      const binary = buffer.subarray(0, 8000).includes(0);
      return {
        ...result,
        content: binary ? null : buffer.toString('utf8'),
        binary,
        tooLarge: false,
      };
    } finally {
      await handle.close();
    }
  }

  async #openFile(path: string) {
    const handle = await open(
      this.resolve(path),
      constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
    ).catch(() => {
      throw new FilesError(`Datei nicht gefunden: ${path}`);
    });
    try {
      const info = await handle.stat();
      const opened = await realpath('/proc/self/fd/' + String(handle.fd)).catch(() => null);
      if (!info.isFile() || !opened || !opened.startsWith((await realpath(this.root)) + sep)) {
        throw new FilesError(`Keine Datei: ${path}`);
      }
      return { handle, info };
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  /** Öffnet eine Datei beliebiger Größe zum Herunterladen. */
  async open(path: string): Promise<{ stream: ReadStream; size: number }> {
    const { handle, info } = await this.#openFile(path);
    // `end` hält die angekündigte Länge ein, auch wenn die Datei gerade weiter wächst.
    const stream = info.size
      ? handle.createReadStream({ end: info.size - 1 })
      : handle.createReadStream();
    return { stream, size: info.size };
  }

  #writes = Promise.resolve();
  write(path: string, content: string, expected?: string): Promise<void> {
    const task = this.#writes.then(async () => {
      if (expected !== undefined && (await this.read(path)).content !== expected)
        throw new FilesError('Datei inzwischen geändert. Entwurf sichern und vergleichen.');
      await this.#write(path, content);
    });
    this.#writes = task.catch(() => undefined);
    return task;
  }
  async #write(path: string, content: string): Promise<void> {
    if (Buffer.byteLength(content) > WORKSPACE_TEXT_LIMIT) {
      throw new FilesError('Die Datei ist zu groß.');
    }
    await this.store(path, content);
  }

  /** Legt eine Datei beliebigen Inhalts ab, etwa aus einem Import. */
  async store(path: string, content: string | Uint8Array): Promise<void> {
    const full = this.resolve(path);
    if (full === this.root) throw new FilesError('Kein Dateiname angegeben.');
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, content);
  }

  async mkdir(path: string): Promise<void> {
    await mkdir(this.resolve(path), { recursive: true });
  }

  async remove(path: string): Promise<void> {
    const full = this.resolve(path);
    if (full === this.root) throw new FilesError('Das Zuhause selbst bleibt.');
    await rm(full, { recursive: true, force: true });
  }

  /** Leert das Zuhause, etwa beim Zurücksetzen von Jarv-OS. */
  async clear(): Promise<void> {
    const names = await readdir(this.root);
    await Promise.all(
      names.map((name) => rm(join(this.root, name), { recursive: true, force: true })),
    );
  }
}

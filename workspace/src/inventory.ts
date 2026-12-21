import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { promisify } from 'node:util';

const readCommand = promisify(execFile);
const ignored = new Set(['node_modules']);
const entryLimit = 2000;
const pageTimeout = 60_000;

type InventoryFile = { path: string; fingerprint: string };
type InventoryPage = {
  files: InventoryFile[];
  truncated: boolean;
  cursor: string | null;
  cron: Awaited<ReturnType<typeof cronStatus>>;
};

async function cronStatus(): Promise<{ fingerprint: string; schedules: string[] } | null> {
  try {
    const { stdout } = await readCommand('/usr/bin/crontab', ['-l'], {
      timeout: 3000,
      maxBuffer: 64_000,
    });
    return {
      fingerprint: createHash('sha256').update(stdout).digest('hex'),
      schedules: stdout
        .split('\n')
        .map((line) => line.trim().match(/^(?:[\d*,/-]+\s+){4}[\d*,/-]+(?=\s)/)?.[0])
        .filter((line) => line !== undefined)
        .slice(0, 40),
    };
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string };
    if (failure.code === 'ENOENT' || failure.stderr?.includes('no crontab for')) return null;
    throw error;
  }
}

// Avoid reading large outputs on every scan. The cache is invalidated on inode or metadata change.
type Cache = Map<string, { metadata: string; fingerprint: string }>;
async function fingerprint(path: string, info: Stats, cache: Cache) {
  const metadata = [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs, info.mode].join('/');
  const previous = cache.get(path);
  if (previous?.metadata === metadata) return previous.fingerprint;
  if (info.size > 256 * 1024 || info.nlink !== 1) return metadata;
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  ).catch(() => null);
  if (!file) return metadata;
  try {
    const verified = await file.stat();
    if (
      !verified.isFile() ||
      verified.dev !== info.dev ||
      verified.ino !== info.ino ||
      verified.size !== info.size
    )
      return metadata;
    const data = Buffer.alloc(verified.size);
    const { bytesRead } = await file.read(data);
    const after = await file.stat();
    if (bytesRead !== verified.size || after.ctimeMs !== info.ctimeMs) return metadata;
    const hash = String(verified.mode) + '/' + createHash('sha256').update(data).digest('hex');
    if (cache.size >= 10000) cache.clear();
    cache.set(path, { metadata, fingerprint: hash });
    return hash;
  } finally {
    await file.close();
  }
}

async function* inventoryFiles(
  home: string,
  cache: Cache,
): AsyncGenerator<InventoryFile | undefined, void> {
  const root = await realpath(home);
  async function* visit(directory: string): AsyncGenerator<InventoryFile | undefined, void> {
    if ((await realpath(directory)) !== directory) return;
    for await (const entry of await opendir(directory)) {
      if (entry.name.startsWith('.') || ignored.has(entry.name) || entry.isSymbolicLink()) {
        yield undefined;
        continue;
      }
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        yield undefined;
        yield* visit(path);
      } else if (entry.isFile()) {
        const info = await lstat(path);
        yield info.isFile()
          ? {
              path: relative(root, path).split(sep).join('/'),
              fingerprint: await fingerprint(path, info, cache),
            }
          : undefined;
      } else yield undefined;
    }
  }
  yield* visit(root);
}

/** Ein Fortsetzungstoken gehört zu genau einem laufenden Bestandsdurchgang. */
export function createInventoryReader(home: string, pageSize = entryLimit) {
  const cache: Cache = new Map();
  let scan: ReturnType<typeof inventoryFiles> | undefined;
  let expected: string | undefined;
  let expiry: NodeJS.Timeout | undefined;
  let reading = false;

  async function close() {
    clearTimeout(expiry);
    const active = scan;
    scan = undefined;
    expected = undefined;
    await active?.return();
  }

  async function read(cursor?: string): Promise<InventoryPage | null> {
    if (reading || (cursor !== undefined && cursor !== expected)) return null;
    reading = true;
    clearTimeout(expiry);
    try {
      if (cursor === undefined) {
        await close();
        scan = inventoryFiles(home, cache);
      }
      const active = scan;
      if (!active) return null;
      const files: InventoryFile[] = [];
      for (let visited = 0; visited < pageSize; visited++) {
        const entry = await active.next();
        if (entry.done) {
          await close();
          return { files, truncated: false, cursor: null, cron: await cronStatus() };
        }
        if (entry.value) files.push(entry.value);
      }
      expected = randomUUID();
      expiry = setTimeout(() => {
        void close().catch(console.warn);
      }, pageTimeout).unref();
      return { files, truncated: true, cursor: expected, cron: null };
    } catch (error) {
      await close();
      throw error;
    } finally {
      reading = false;
    }
  }

  return { read, close };
}

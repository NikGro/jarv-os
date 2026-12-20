import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, opendir, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { promisify } from 'node:util';

const readCommand = promisify(execFile);
const ignored = new Set(['node_modules']);
const entryLimit = 2000;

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

/** Liefert Dateimetadaten aus dem Zuhause. Dateiinhalte und Cron-Befehle bleiben dort. */
export async function inspectHome(home: string) {
  const root = await realpath(home);
  const files: { path: string; fingerprint: string }[] = [];
  let visited = 0;
  let truncated = false;
  async function visit(directory: string): Promise<void> {
    if ((await realpath(directory)) !== directory) return;
    for await (const entry of await opendir(directory)) {
      if (++visited > entryLimit) {
        truncated = true;
        return;
      }
      if (entry.name.startsWith('.') || ignored.has(entry.name) || entry.isSymbolicLink()) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) {
        const info = await lstat(path);
        if (info.isFile())
          files.push({
            path: relative(root, path).split(sep).join('/'),
            fingerprint: [info.size, info.mtimeMs, info.ctimeMs].join('/'),
          });
      }
      if (truncated) return;
    }
  }
  await visit(root);
  return { files, truncated, cron: await cronStatus() };
}

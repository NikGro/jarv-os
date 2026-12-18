import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** Ordner im Zuhause des Arbeitsplatzes, in den das frühere Notizbuch zieht. */
export const NOTEBOOK_FOLDER = 'notizbuch';

/**
 * Das frühere Notizbuch des Agenten (Markdown-Dateien im Datenordner des Cores) zieht
 * einmalig ins Zuhause des Arbeitsplatzes. Erst wenn alle Dateien dort sind, verschwindet
 * der alte Ordner; scheitert etwas, versucht es der nächste Start erneut.
 */
export async function moveNotebook(
  from: string,
  workspace: { write: (path: string, content: string) => Promise<void> },
): Promise<number> {
  if (!existsSync(from)) return 0;
  const files = readdirSync(from, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => join(entry.parentPath, entry.name));
  for (const file of files) {
    const path = relative(from, file).split(sep).join('/');
    await workspace.write(`${NOTEBOOK_FOLDER}/${path}`, readFileSync(file, 'utf8'));
  }
  rmSync(from, { recursive: true });
  return files.length;
}

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { PdfPage } from '@jarvos/schema';
import { FilesError } from './files.js';

const run = promisify(execFile);
const limits = { timeout: 20_000, maxBuffer: 16 * 1024 * 1024 };

/** Eine Seite eines PDFs als Bild; so sieht sie auf jedem Gerät gleich aus. */
export async function pdfPage(file: string, page: number): Promise<PdfPage> {
  try {
    const info = await run('pdfinfo', [file], limits);
    const pages = Number(/^Pages:\s+(\d+)/m.exec(info.stdout)?.[1] ?? 0);
    const number = String(page);
    const image = await run(
      'pdftoppm',
      ['-jpeg', '-scale-to-x', '1400', '-scale-to-y', '-1', '-f', number, '-l', number, file],
      { ...limits, encoding: 'buffer' },
    );
    return { pages, image: image.stdout.toString('base64') };
  } catch {
    throw new FilesError('Das PDF lässt sich nicht anzeigen.');
  }
}

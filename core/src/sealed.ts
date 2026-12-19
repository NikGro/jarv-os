import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Ein Geheimnis, verschlüsselt mit AES-256-GCM. */
export interface Sealed {
  iv: string;
  tag: string;
  data: string;
}

/** Der Schlüssel im Ordner für Geheimes; er entsteht beim ersten Start. */
const KEY_FILE = 'tresor-schluessel';

/**
 * Verschlüsselt Geheimnisse mit dem Schlüssel im Ordner für Geheimes. Tresor und
 * Verbindungen teilen sich so einen Schlüssel.
 */
export class Sealer {
  readonly #key: Buffer;

  constructor(dir: string) {
    this.#key = loadKey(join(dir, KEY_FILE));
  }

  seal(secret: string): Sealed {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.#key, iv);
    const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    };
  }

  open({ iv, tag, data }: Sealed): string {
    const decipher = createDecipheriv('aes-256-gcm', this.#key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
      'utf8',
    );
  }
}

/** Liest eine JSON-Datei; fehlt sie, gilt `fallback`. */
export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
}

/** Schreibt eine JSON-Datei nur für den Besitzer, erst ganz, dann an ihren Platz. */
export function writeJson(file: string, value: unknown): void {
  const temp = `${file}.neu`;
  writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
  renameSync(temp, file);
}

/** Liest den Schlüssel oder legt ihn beim ersten Start an. */
function loadKey(file: string): Buffer {
  try {
    return Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const key = randomBytes(32);
  writeFileSync(file, key.toString('base64'), { mode: 0o600 });
  return key;
}

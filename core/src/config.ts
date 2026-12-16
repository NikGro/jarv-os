import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Die gebaute Web-GUI im Repository, relativ zu dieser Datei. */
const bundledWebDir = resolve(fileURLToPath(import.meta.url), '../../../web/dist');

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** Gebaute Web-GUI, die der Core selbst ausliefert; fehlt sie, nur die API. */
  webDir: string | undefined;
}

/** Liest die Konfiguration aus Umgebungsvariablen, mit Standardwerten für den Betrieb ohne Einrichtung. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.JARVOS_PORT ?? 8040);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Ungültiger Port: ${String(env.JARVOS_PORT)}`);
  }
  return {
    port,
    host: env.JARVOS_HOST ?? '0.0.0.0',
    dataDir: env.JARVOS_DATA_DIR ?? join(process.cwd(), 'data'),
    webDir: env.JARVOS_WEB_DIR ?? (existsSync(bundledWebDir) ? bundledWebDir : undefined),
  };
}

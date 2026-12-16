import { join } from 'node:path';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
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
  };
}

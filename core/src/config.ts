import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { OAuthConfig } from './connectors/oauth.js';

/** Die gebaute Web-GUI im Repository, relativ zu dieser Datei. */
const bundledWebDir = resolve(fileURLToPath(import.meta.url), '../../../web/dist');
/** Die Werkzeug-Sammlung im Repository. */
const bundledToolsDir = resolve(fileURLToPath(import.meta.url), '../../../tools');

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** Gebaute Web-GUI, die der Core selbst ausliefert; fehlt sie, nur die API. */
  webDir: string | undefined;
  /** Die Werkzeug-Sammlung (`tools/` im Repository); ihre Werkzeuge laufen im Arbeitsplatz. */
  toolsDir: string;
  /** Adresse des Arbeitsplatz-Dienstes; ohne gibt es keinen Arbeitsplatz. */
  workspaceUrl: string | undefined;
  /** Gemeinsamer Schlüssel mit dem Arbeitsplatz; der Core legt ihn an. */
  workspaceKeyFile: string;
  /** Projekt-Server für Import und App, z. B. `https://relay.example.org`. */
  relayUrl: string | undefined;
  /** Gemeinsamer Ordner mit dem Betriebssystem; fehlt, wenn Jarv-OS nur als Container läuft. */
  systemDir: string | undefined;
  /** Whisper und Piper im Wyoming-Protokoll, z. B. `tcp://whisper:10300`. */
  speechRecognitionUrl: string | undefined;
  speechSynthesisUrl: string | undefined;
  /**
   * Adressen, unter denen man Jarv-OS im Heimnetz erreicht, z. B. `http://jarv-os.local:8040`.
   * Der Bildschirm am Gerät prüft sie und nimmt dazu die Adressen der Netzwerkkarten.
   */
  publicUrls: string[];
  /**
   * App-Registrierungen für Verbindungen zu Google und Microsoft; ohne lassen sich diese
   * Anbieter nicht verbinden. iCloud braucht keine.
   */
  oauth: OAuthConfig;
}

function relayOrigin(value: string | undefined) {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/')
    return undefined;
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  return url.protocol === 'https:' || (local && url.protocol === 'http:') ? url.origin : undefined;
}

/** Liest die Konfiguration aus Umgebungsvariablen, mit Standardwerten für den Betrieb ohne Einrichtung. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.JARVOS_PORT ?? 8040);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Ungültiger Port: ${String(env.JARVOS_PORT)}`);
  }
  const dataDir = env.JARVOS_DATA_DIR ?? join(process.cwd(), 'data');
  return {
    port,
    host: env.JARVOS_HOST ?? '0.0.0.0',
    dataDir,
    webDir: env.JARVOS_WEB_DIR ?? (existsSync(bundledWebDir) ? bundledWebDir : undefined),
    toolsDir: env.JARVOS_TOOLS_DIR ?? bundledToolsDir,
    workspaceUrl: env.JARVOS_WORKSPACE_URL || undefined,
    workspaceKeyFile:
      env.JARVOS_WORKSPACE_KEY_FILE ?? join(dataDir, 'geheim', 'arbeitsplatz-schluessel'),
    relayUrl: relayOrigin(env.JARVOS_RELAY_URL),
    systemDir: env.JARVOS_SYSTEM_DIR || undefined,
    speechRecognitionUrl: env.JARVOS_STT_URL || undefined,
    speechSynthesisUrl: env.JARVOS_TTS_URL || undefined,
    publicUrls: (env.JARVOS_PUBLIC_URL ?? '')
      .split(',')
      .map((url) => url.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    oauth: {
      ...(env.JARVOS_GOOGLE_CLIENT_ID &&
        env.JARVOS_GOOGLE_CLIENT_SECRET && {
          google: {
            clientId: env.JARVOS_GOOGLE_CLIENT_ID,
            clientSecret: env.JARVOS_GOOGLE_CLIENT_SECRET,
          },
        }),
      ...(env.JARVOS_MICROSOFT_CLIENT_ID && {
        microsoft: { clientId: env.JARVOS_MICROSOFT_CLIENT_ID },
      }),
    },
  };
}

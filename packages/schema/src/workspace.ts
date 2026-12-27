import { z } from 'zod';
import { TRIGGER_RUN_LIMIT } from './objects.js';
import { SecretEnvName } from './vault.js';

/** Hier lädt man eine Datei aus dem Arbeitsplatz herunter, mit `?path=`. */
export const FILE_UPLOAD_PATH = '/files/upload';
export const FILE_DOWNLOAD_PATH = '/files/download';
/** Ein Eintrag im Zuhause des Arbeitsplatzes. `path` ist relativ zum Zuhause. */
export interface WorkspaceEntry {
  name: string;
  path: string;
  type: 'file' | 'folder';
  size: number;
  modifiedAt: string;
}

/** Inhalt einer Datei; `content` fehlt bei Binärdateien und zu großen Dateien. */
export interface WorkspaceFile {
  path: string;
  size: number;
  content: string | null;
  binary: boolean;
  tooLarge: boolean;
}

/** Eine Seite eines PDFs als JPEG in Base64. */
export interface PdfPage {
  pages: number;
  image: string;
}

/** Ergebnis eines Befehls im Arbeitsplatz. */
export interface CommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** Die Ausgabe war länger und wurde gekürzt. */
  truncated: boolean;
  durationMs: number;
}

/** So viele Befehle des Agenten zeigt der Verlauf im Terminal höchstens. */
export const COMMAND_HISTORY_LIMIT = 50;
/** So viele Zeichen je Ausgabe hält der Verlauf, die letzten. */
export const COMMAND_HISTORY_OUTPUT = 4000;

/** Ein Befehl, den der Agent im Arbeitsplatz ausgeführt hat, für den Verlauf im Terminal. */
export interface CommandRecord {
  id: string;
  command: string;
  cwd: string | null;
  startedAt: string;
  /** `null`, solange er läuft. */
  result: CommandResult | null;
}

/**
 * Zustand des Arbeitsplatzes: `missing` ohne eingerichteten Arbeitsplatz (z. B. in der
 * Entwicklung), `offline`, wenn der Container nicht antwortet.
 */
export interface WorkspaceStatus {
  state: 'missing' | 'offline' | 'online';
  /** Pfad des Zuhauses im Arbeitsplatz, z. B. `/home/jarv`. */
  home: string | null;
}

/** Größte Datei, die Arbeitsplatz und Oberfläche als Text lesen und schreiben. */
export const WORKSPACE_TEXT_LIMIT = 1024 * 1024;

/** Pfad, unter dem der Core im Arbeitsplatz einen laufenden Befehl startet. */
export const WATCH_PATH = '/watch';

/**
 * Erste Nachricht an `WATCH_PATH`: welcher Befehl läuft. Jede Zeile seiner Ausgabe kommt an;
 * so laufen Hintergrundprozesse, Skript-Auslöser und die Abläufe von Auslösern.
 */
export const WatchStart = z.object({
  command: z.string().min(1).max(TRIGGER_RUN_LIMIT),
  /** Zusätzliche Umgebungsvariablen für den Befehl, etwa Passwörter aus dem Tresor. */
  env: z.record(SecretEnvName, z.string()).optional(),
  /**
   * Ob der Befehl mit `jarvos-prompt` den Agenten wecken und mit `jarvos-event` dem
   * Herzschlag Neues geben darf (Ablauf eines Auslösers).
   */
  prompts: z.boolean().optional(),
});
export type WatchStart = z.infer<typeof WatchStart>;

/** Was der Arbeitsplatz von einem laufenden Befehl meldet: Zeilen, Weckrufe, Neues und das Ende. */
export const WatchOutput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('line'), text: z.string() }),
  z.object({ type: z.literal('exit'), code: z.number().int().nullable(), error: z.string() }),
  /** Der Befehl hat mit `jarvos-prompt` einen Auftrag (und auf Wunsch Daten) geschickt. */
  z.object({ type: z.literal('prompt'), text: z.string(), data: z.string().nullable() }),
  /** Der Befehl hat mit `jarvos-event` Neues für den Herzschlag geschickt. */
  z.object({ type: z.literal('event'), data: z.string() }),
]);
export type WatchOutput = z.infer<typeof WatchOutput>;

/** Was der Browser im Arbeitsplatz tun soll. Selektoren sind Playwright-Selektoren. */
export const BrowserAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('open'), url: z.url({ protocol: /^https?$/ }) }),
  z.object({ type: z.literal('click'), selector: z.string().min(1).max(1000) }),
  z.object({
    type: z.literal('type'),
    selector: z.string().min(1).max(1000),
    text: z.string().max(10_000),
    submit: z.boolean().default(false),
  }),
  z.object({ type: z.literal('press'), key: z.string().min(1).max(50) }),
  z.object({ type: z.literal('back') }),
  z.object({ type: z.literal('read') }),
  z.object({ type: z.literal('close') }),
]);
export type BrowserAction = z.input<typeof BrowserAction>;

/** Was der Browser nach einer Aktion zeigt; ohne offene Seite `null`. */
export interface BrowserView {
  url: string;
  title: string;
  /** Die Seite als Baum der Bedienelemente (Playwright-ARIA-Snapshot), gekürzt. */
  snapshot: string;
  /** Bildschirmfoto als JPEG in Base64. */
  screenshot: string;
  at: string;
}

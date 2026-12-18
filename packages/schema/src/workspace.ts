import { z } from 'zod';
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

/** Pfad des Terminals: im Core für Browser, im Arbeitsplatz für den Core. */
export const TERMINAL_PATH = '/terminal';

/** Nachrichten vom Terminal-Client; die Ausgabe kommt als rohe Bytes zurück. */
export const TerminalInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('input'), data: z.string().max(65_536) }),
  z.object({
    type: z.literal('resize'),
    cols: z.number().int().min(10).max(500),
    rows: z.number().int().min(5).max(500),
  }),
]);
export type TerminalInput = z.infer<typeof TerminalInput>;

/** Pfad, unter dem der Core im Arbeitsplatz einen Beobachter startet. */
export const WATCH_PATH = '/watch';

/**
 * Erste Nachricht an `WATCH_PATH`: welcher Befehl durch welchen Filter läuft. Ohne Filter kommt
 * jede Zeile an, so laufen auch Hintergrundprozesse.
 */
export const WatchStart = z.object({
  command: z.string().min(1).max(2000),
  pattern: z.string().max(500).default(''),
  ignoreCase: z.boolean().default(false),
});
export type WatchStart = z.infer<typeof WatchStart>;

/** Was der Arbeitsplatz von einem Beobachter meldet: passende Zeilen und das Ende. */
export const WatchOutput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('line'), text: z.string() }),
  z.object({ type: z.literal('exit'), code: z.number().int().nullable(), error: z.string() }),
]);
export type WatchOutput = z.infer<typeof WatchOutput>;

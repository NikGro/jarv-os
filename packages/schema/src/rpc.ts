import { z } from 'zod';
import type { AccountInfo, SessionInfo } from './access.js';
import type {
  BrowserView,
  CommandRecord,
  PdfPage,
  WorkspaceEntry,
  WorkspaceFile,
  WorkspaceStatus,
} from './workspace.js';
import { WORKSPACE_TEXT_LIMIT } from './workspace.js';
import { ProgramName, type PackageHit, type Programs } from './programs.js';
import type { Consumption } from './consumption.js';
import type { SpeechStatus } from './speech.js';
import type { RemoteStatus } from './remote.js';
import { SystemRequest, type SystemStatus } from './system.js';
import { VAULT_FIELD_LIMIT, VaultInput, type VaultEntry } from './vault.js';
import {
  ApprovalScope,
  type ApprovalRisk,
  Channel,
  ObjectId,
  type ConnectorProvider,
  type Repeat,
  type ObjectMap,
  type JobState,
  type JobType,
  type WatcherKind,
} from './objects.js';
import {
  SKILL_BODY_LIMIT,
  SkillDescription,
  CatalogSource,
  SkillName,
  type Skill,
  type SkillSummary,
  type CatalogSkill,
  type ToolInfo,
} from './skills.js';

/** Die festen Wissensbereiche, die in jedem Gespräch mitgeladen werden. */
export const Pillar = z.enum(['character', 'user', 'memory']);
export type Pillar = z.infer<typeof Pillar>;

export interface Decision {
  grant?: ApprovalRisk;
  id: string;
  category: string;
  text: string;
  until: string | null;
}

/** Ein Stück Verlauf mit den Objekten, auf die seine Nachrichten verweisen. */
export interface HistoryPage {
  objects: ObjectMap;
  /** Ob es noch ältere Nachrichten gibt. */
  older: boolean;
}

export interface HistoryHit {
  id: string;
  conversationId: string;
  kind: 'message' | 'job' | 'archive';
  title: string;
  excerpt: string;
  at: string;
}

/**
 * Wovon ein Journal-Eintrag erzählt: einem Gespräch (zusammengefasst, sobald es still wird)
 * oder dem Durchgang eines Helfers, Prozesses oder Wächters.
 */
export type JournalKind = 'conversation' | Exclude<JobType, 'watcher'> | WatcherKind;

/** Ein Eintrag im Journal, dem Archiv hinter der Suche. */
export interface JournalEntry {
  id: number;
  at: string;
  kind: JournalKind;
  /** Wie ein Helfer, Prozess oder Wächter geendet hat; bei Gesprächen `null`. */
  state: JobState | null;
  channel: Channel | null;
  /** Das Gespräch, aus dem der Eintrag stammt; `null` bei alten Einträgen. */
  conversationId: string | null;
  /** Titel des Gesprächs (leer beim Chat) oder des Helfers und Prozesses. */
  subject: string;
  /** Die kurze Zusammenfassung oder das Ergebnis. */
  summary: string;
  /** Nur bei Suchtreffern: der Ausschnitt rund um die Fundstelle; sonst leer. */
  excerpt: string;
}

/**
 * Zustand des Zugangs zu Claude. `missing`: kein Token; `unchecked`: Token da, aber noch
 * nicht benutzt; `working`: die letzte Anfrage ging durch; `rejected`: Claude hat das Token abgelehnt.
 */
export const AccountState = z.enum(['missing', 'unchecked', 'working', 'rejected']);
export type AccountState = z.infer<typeof AccountState>;

/** Wer den Agenten antreibt. Verbunden sein können mehrere, aktiv ist immer nur einer. */
export const AiProvider = z.enum(['claude', 'openai', 'gemini']);
export type AiProvider = z.infer<typeof AiProvider>;

export const ApiConfig = z.object({
  provider: AiProvider.exclude(['claude']),
  key: z.string().trim().min(10).max(1000),
  model: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/),
  fast: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/),
});
export type ApiConfig = z.infer<typeof ApiConfig>;
export const ProviderLogin = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('chatgpt') }),
  ApiConfig.pick({ model: true, fast: true }).extend({
    provider: z.literal('gemini'),
    origin: z.url().max(512),
    project: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
    clientId: z.string().trim().max(500).endsWith('.apps.googleusercontent.com'),
    clientSecret: z.string().trim().min(1).max(500),
  }),
]);
export type ProviderLogin = z.infer<typeof ProviderLogin>;
export interface LoginChallenge {
  id: string;
  url: string;
  code?: string;
}
export interface AccountStatus {
  login?: 'chatgpt' | 'google';
  fast?: string;
  /** Alle Anbieter mit gespeichertem Zugang; zwischen ihnen wechselt man ohne neue Anmeldung. */
  connected: AiProvider[];
  /** Der aktive Anbieter, wenn es nicht Claude ist. */
  provider?: ApiConfig['provider'];
  model?: string;
  state: AccountState;
  /** Woher das Token kommt: in der Oberfläche eingegeben oder per Umgebungsvariable. */
  source: 'stored' | 'env' | null;
  /** Zeitpunkt der letzten erfolgreichen Anfrage. */
  lastOkAt: string | null;
  /**
   * Ist das Kontingent des Abos erschöpft, bis wann (ISO; `until` ist `null`, wenn Claude es
   * nicht sagt). Sonst `null`.
   */
  limit: { until: string | null } | null;
}

/**
 * Ein Zeitfenster des Abo-Kontingents: `five_hour`, `seven_day` oder ein Modell mit eigenem
 * Wochenfenster (`model`, dann mit `label`). `utilization` in Prozent.
 */
export interface UsageWindow {
  kind: 'five_hour' | 'seven_day' | 'model';
  label: string | null;
  utilization: number;
  resetsAt: string | null;
}

/**
 * Anfragen, die keine Objekte verändern: Gedächtnis und Skills lesen und pflegen, Läufe steuern.
 * Jede Methode hat ein Schema für ihre Parameter; die Ergebnistypen stehen in `RpcResults`.
 */
/** Ein Vorschlag des Import-Helfers. Übernommen wird er erst nach der Prüfung. */
export type MoveChange =
  | { kind: Pillar; content: string; previous: string }
  | {
      kind: 'skill';
      name: string;
      description: string;
      instructions: string;
      /** Übertragene Dateien (`from`), die mit in den Ordner des Skills kommen. */
      files: { from: string; path: string }[];
      previous: string;
    }
  | { kind: 'note'; path: string; content: string }
  | { kind: 'trigger'; trigger: MoveTrigger }
  | { kind: 'journal'; topic: string; summary: string; details: string };

/** Ein Auslöser aus dem Import; er entsteht immer pausiert. */
export type MoveTrigger = { title: string; run: string } & (
  { type: 'schedule'; repeat: Repeat } | { type: 'webhook' } | { type: 'watcher'; command: string }
);

/** Etwas fürs Gedächtnis, das ein Helfer beim Import gefunden hat. */
export interface MoveFact {
  area: Pillar;
  text: string;
}

/** Größte Datei, die ein Import annimmt, und wie viel insgesamt. */
export const MOVE_FILE_LIMIT = 25 * 1024 * 1024;
export const MOVE_TOTAL_LIMIT = 250 * 1024 * 1024;

export interface MoveStatus {
  state:
    'unavailable' | 'idle' | 'waiting' | 'receiving' | 'sorting' | 'review' | 'done' | 'failed';
  online: boolean;
  files: string[];
  bytes: number;
  chats?: boolean;
  url?: string;
  password?: string;
  expires?: string;
  /** Anteil der gesichteten Texte beim Einsortieren, 0 bis 1. */
  progress?: number;
  /** So viele Minuten dürfte das Einsortieren höchstens dauern. */
  minutes?: number;
  /** Die Vorschläge zur Prüfung. `changed`: Der heutige Stand wich beim Übernehmen ab. */
  review?: { id: string; changes: MoveChange[]; changed: boolean };
  /** Dateien, die der Helfer nicht vollständig gesichtet hat. */
  left?: string[];
  /** Dateien, in denen der bisherige Assistent etwas geschwärzt hat. */
  gaps?: string[];
  /** Was nur die Person klären kann, in den Worten des Helfers. */
  open?: string;
  /** Wie viele Vorschläge übernommen wurden. */
  applied?: number;
}
export const McpInput = z.object({
  origin: z.string().max(512).optional(),
  name: z.string().trim().min(1).max(120),
  endpoint: z.string().trim().min(1).max(1500),
  local: z.boolean(),
  vault: z.string().trim().max(120),
});
export type McpInput = z.infer<typeof McpInput>;
export interface McpInfo {
  id: string;
  name: string;
  instant: boolean;
  state: 'connected' | 'failed' | 'off';
}
export interface McpEntry {
  name: string;
  endpoint: string;
  description: string;
}
export const rpcMethods = {
  'account.api': ApiConfig,
  /** Wechselt zu einem Anbieter, der schon verbunden ist. */
  'account.switch': z.object({ provider: AiProvider }),
  'account.provider.start': ProviderLogin,
  'account.provider.finish': z.object({ id: z.uuid(), cancel: z.boolean() }),
  'mcp.catalog': z.object({ query: z.string().max(100) }),
  'mcp.list': z.object({}),
  'mcp.add': McpInput,
  'mcp.change': z.object({ id: z.uuid(), action: z.enum(['enable', 'disable', 'delete']) }),
  'memory.read': z.object({ pillar: Pillar }),
  'memory.write': z.object({
    pillar: Pillar,
    content: z.string(),
    expected: z.string().optional(),
  }),
  'decisions.list': z.object({}),
  'decisions.delete': z.object({ id: ObjectId }),
  'history.search': z.object({ query: z.string().max(500) }),
  'history.summarize': z.object({
    query: z.string().trim().min(1).max(500),
    language: z.enum(['de', 'en']),
  }),
  'skills.list': z.object({}),
  'skills.read': z.object({ name: SkillName }),
  /** Legt einen Skill an oder überschreibt seine `SKILL.md`; weitere Dateien bleiben. */
  'skills.write': z.object({
    name: SkillName,
    description: SkillDescription,
    body: z.string().max(SKILL_BODY_LIMIT),
  }),
  'skills.delete': z.object({ name: SkillName }),
  /** Die Skills der Kataloge, mit ihrem Zustand hier. */
  'skills.catalog': z.object({}),
  /** Die Anleitung eines Skills im Katalog, zum Lesen vor dem Übernehmen. */
  'skills.catalogRead': z.object({ source: CatalogSource, name: SkillName }),
  /** Übernimmt einen Skill aus dem Katalog mit allen Dateien. */
  'skills.adopt': z.object({ source: CatalogSource, name: SkillName }),
  'migration.open': z.object({ chats: z.boolean().default(true) }),
  /** Übernimmt die Vorschläge mit diesen Nummern und verwirft die übrigen. */
  'migration.review': z.object({ id: z.string(), accept: z.array(z.number().int().min(0)) }),
  'migration.status': z.object({}),
  'migration.finish': z.object({}),
  'migration.cancel': z.object({}),
  /** Die Werkzeuge, die der Agent gerade hat. */
  'tools.list': z.object({}),
  /** Ältere Nachrichten vor `before`; mit `until` mindestens bis zu dieser zurück. */
  'chat.history': z.object({
    conversationId: ObjectId,
    before: ObjectId,
    until: ObjectId.optional(),
  }),
  'chat.stop': z.object({ conversationId: ObjectId }),
  /** Schiebt die wartenden Nachrichten in die laufende Arbeit ein. */
  'chat.insert': z.object({ conversationId: ObjectId }),
  'chat.retry': z.object({ messageId: ObjectId }),
  'triggers.run': z.object({ id: ObjectId }),
  'triggers.rotateWebhook': z.object({ id: ObjectId }),
  'account.status': z.object({}),
  /** Prüft das Token mit einer kurzen Anfrage an Claude und speichert es nur, wenn es funktioniert. */
  'account.connect': z.object({ token: z.string().trim().min(1).max(1000) }),
  /** Startet `claude setup-token` im Hintergrund und gibt den Anmelde-Link zurück. */
  'account.login.start': z.object({}),
  /** Gibt den Code aus dem Browser ein; das Token, das Claude daraufhin ausgibt, wird verbunden. */
  'account.login.finish': z.object({ code: z.string().trim().min(1).max(1000) }),
  /** Der Link einer offenen Anmeldung, damit sie nach einem Neuladen weitergeht. */
  'account.login.pending': z.object({}),
  'account.check': z.object({}),
  /** Entfernt den Zugang des aktiven Anbieters; danach ist wieder Claude an der Reihe. */
  'account.disconnect': z.object({}),
  /** Die Kontingente des Abos; `null`, wenn Claude sie gerade nicht nennt. */
  'account.usage': z.object({}),
  /** Was die Modelle in den letzten Tagen verbraucht haben, je Zweck. */
  'consumption.read': z.object({ days: z.number().int().min(1).max(30) }),
  'access.current': z.object({}),
  'system.reset': z.object({ confirmation: z.literal('reset') }),
  /**
   * Wie die App dieses Gerät erreicht. `local` ist die Adresse, unter der die Oberfläche gerade
   * offen ist; `null`, wenn ein Handy sie nicht erreichen kann.
   */
  'remote.status': z.object({
    local: z
      .url({ protocol: /^https?$/ })
      .max(200)
      .nullable(),
  }),
  /** Meldet einen Fehler ans Projekt; der Bericht erscheint öffentlich auf GitHub, der Kontakt nicht. */
  'report.send': z.object({
    text: z.string().trim().min(1).max(4000),
    contact: z.string().trim().max(200),
    debug: z.string().max(50_000),
  }),
  /** Der Zustand des Betriebssystems; `null`, wenn Jarv-OS nur als Container läuft. */
  'system.status': z.object({}),
  /** Sucht nach einem Update oder installiert es; danach startet das Gerät neu. */
  'system.update': z.object({ request: SystemRequest }),
  'onboarding.finish': z.object({}),
  /** Startet das erste Gespräch mit dem Agenten im Hauptchat, falls es noch keins gab. */
  'onboarding.hatch': z.object({ language: z.string().min(2).max(35) }),
  'access.sessions': z.object({}),
  /** Meldet ein Gerät ab; seine offenen Verbindungen werden getrennt. */
  'access.revoke': z.object({ id: z.string().min(1).max(100) }),
  /** Ändert das Passwort und meldet alle anderen Geräte ab. */
  'access.changePassword': z.object({
    current: z.string().min(1).max(200),
    next: z.string().min(1).max(200),
  }),
  /** Stoppt einen Hintergrundprozess. */
  'jobs.stop': z.object({ id: ObjectId }),
  /** Beantwortet eine Rückfrage des Agenten vor einem Befehl. */
  'approvals.decide': z.object({
    id: ObjectId,
    decision: z.union([ApprovalScope, z.literal('deny')]),
  }),
  'vault.list': z.object({}),
  /** Legt einen Eintrag an oder ändert ihn. */
  'vault.save': VaultInput,
  'vault.delete': z.object({ id: z.string().min(1).max(100) }),
  /** Zeigt ein geheimes Feld eines Eintrags. */
  'vault.reveal': z.object({ id: z.string().min(1).max(100), label: z.string().max(60) }),
  /** Beantwortet die Bitte des Agenten um ein Passwort; `null` lehnt ab. */
  'vault.answer': z.object({
    id: ObjectId,
    /** Die Werte in der Reihenfolge der erbetenen Felder. */
    values: z.array(z.string().max(8000)).max(VAULT_FIELD_LIMIT).nullable(),
  }),
  /** Welche Anbieter sich verbinden lassen. */
  'connectors.available': z.object({}),
  /** Beginnt die Anmeldung bei Google; `origin` ist die Adresse, unter der Jarv-OS offen ist. */
  'connectors.google': z.object({ origin: z.url({ protocol: /^https?$/ }) }),
  /** Beginnt die Anmeldung bei Microsoft mit Gerätecode. */
  'connectors.microsoft': z.object({}),
  /** Verbindet iCloud mit Apple-ID und app-spezifischem Passwort. */
  'connectors.icloud': z.object({
    username: z.string().trim().min(3).max(200),
    password: z.string().trim().min(1).max(200),
  }),
  'connectors.remove': z.object({ id: ObjectId }),
  'speech.status': z.object({}),
  'workspace.status': z.object({}),
  /** Was der Browser im Arbeitsplatz zuletzt gezeigt hat. */
  'workspace.browser': z.object({}),
  'workspace.history': z.object({}),
  'workspace.list': z.object({ path: z.string().max(1000).default('') }),
  'workspace.read': z.object({ path: z.string().min(1).max(1000) }),
  /** Eine Seite eines PDFs als Bild. */
  'workspace.pdf': z.object({
    path: z.string().min(1).max(1000),
    page: z.number().int().min(1).max(10_000),
  }),
  /** Was im Arbeitsplatz installiert ist. */
  'programs.list': z.object({}),
  /** Sucht in den Debian-Paketquellen. */
  'programs.search': z.object({ query: z.string().trim().min(2).max(100) }),
  /** Installiert ein Debian-Paket; der Fortschritt steht im Terminal. */
  'programs.install': z.object({ name: ProgramName }),
  'workspace.write': z.object({
    expected: z.string().max(WORKSPACE_TEXT_LIMIT).optional(),
    path: z.string().min(1).max(1000),
    content: z.string().max(WORKSPACE_TEXT_LIMIT),
  }),
  'workspace.mkdir': z.object({ path: z.string().min(1).max(1000) }),
  'workspace.delete': z.object({ path: z.string().min(1).max(1000) }),
} as const;

export type RpcMethod = keyof typeof rpcMethods;
export type RpcParams<M extends RpcMethod> = z.input<(typeof rpcMethods)[M]>;

export interface RpcResults {
  'account.api': AccountStatus;
  'account.switch': AccountStatus;
  'account.provider.start': LoginChallenge;
  'account.provider.finish': boolean;
  'mcp.catalog': McpEntry[];
  'mcp.list': McpInfo[];
  'mcp.add': { url: string } | null;
  'mcp.change': null;
  'memory.read': { content: string; limit: number };
  'memory.write': null;
  'decisions.list': Decision[];
  'decisions.delete': null;
  'history.search': HistoryHit[];
  'history.summarize': string | null;
  'approvals.decide': null;
  'jobs.stop': null;
  'vault.list': VaultEntry[];
  'vault.save': VaultEntry;
  'vault.delete': null;
  'vault.reveal': { secret: string };
  'vault.answer': null;
  'skills.list': SkillSummary[];
  'skills.read': Skill;
  'skills.write': null;
  'skills.delete': null;
  'skills.catalog': CatalogSkill[];
  'skills.catalogRead': string;
  'skills.adopt': null;
  'migration.open': MoveStatus;
  'migration.review': MoveStatus;
  'migration.status': MoveStatus;
  'migration.finish': MoveStatus;
  'migration.cancel': MoveStatus;
  'tools.list': ToolInfo[];
  'chat.history': HistoryPage;
  'chat.stop': null;
  'chat.insert': null;
  'chat.retry': null;
  'triggers.run': null;
  'triggers.rotateWebhook': null;
  'account.status': AccountStatus;
  'account.connect': AccountStatus;
  'account.login.start': { url: string };
  'account.login.finish': AccountStatus;
  'account.login.pending': { url: string | null };
  'account.check': AccountStatus;
  'account.disconnect': AccountStatus;
  'account.usage': UsageWindow[] | null;
  'consumption.read': Consumption[];
  'access.current': AccountInfo;
  'system.reset': null;
  'remote.status': RemoteStatus;
  'report.send': { url: string };
  'system.status': SystemStatus | null;
  'system.update': null;
  'onboarding.finish': null;
  'onboarding.hatch': { conversationId: string; started: boolean };
  'access.sessions': SessionInfo[];
  'access.revoke': null;
  'access.changePassword': null;
  'connectors.available': Record<ConnectorProvider, boolean>;
  'connectors.google': { url: string };
  'connectors.microsoft': { userCode: string; verificationUri: string };
  'connectors.icloud': null;
  'connectors.remove': null;
  'speech.status': SpeechStatus;
  'workspace.status': WorkspaceStatus;
  'workspace.browser': BrowserView | null;
  'workspace.history': CommandRecord[];
  'workspace.list': WorkspaceEntry[];
  'workspace.read': WorkspaceFile;
  'workspace.pdf': PdfPage;
  'programs.list': Programs;
  'programs.search': PackageHit[];
  'programs.install': null;
  'workspace.write': null;
  'workspace.mkdir': null;
  'workspace.delete': null;
}

export const RpcMethodSchema = z.enum(Object.keys(rpcMethods) as [RpcMethod, ...RpcMethod[]]);

/** Bereiche außerhalb der Objekte, deren Änderung der Core allen Clients meldet. */
export const Topic = z.enum([
  'memory',
  'skills',
  'account',
  'access',
  'workspace',
  'commands',
  'vault',
  'browser',
  'system',
  'remote',
]);
export type Topic = z.infer<typeof Topic>;

/** Darüber fragt die iPhone-App im Hintergrund, was Jarv geschrieben hat. */
export const NEWS_PATH = '/news';

export interface News {
  /** Der Name des Wesens, Titel der Mitteilung. */
  name: string;
  messages: { id: string; conversationId: string; text: string }[];
  /** Für die nächste Anfrage, damit nichts fehlt und nichts doppelt kommt. */
  cursor: string;
}

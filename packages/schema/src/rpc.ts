import { z } from 'zod';
import { Profile, Role, Username, type Invite, type Person, type SessionInfo } from './access.js';
import type {
  BrowserView,
  CommandRecord,
  WorkspaceEntry,
  WorkspaceFile,
  WorkspaceStatus,
} from './workspace.js';
import { WORKSPACE_TEXT_LIMIT } from './workspace.js';
import type { SpeechStatus } from './speech.js';
import { VaultInput, type VaultEntry } from './vault.js';
import {
  ApprovalScope,
  type ApprovalRisk,
  Channel,
  ObjectId,
  type ConnectorProvider,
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

/**
 * Die festen Wissensbereiche, die in jedem Gespräch mitgeladen werden: der Charakter für
 * alle, Wissen über die Person und ihre Regeln je Person.
 */
export const Pillar = z.enum(['character', 'user', 'rules', 'memory']);
export type Pillar = z.infer<typeof Pillar>;

export interface Decision {
  grant?: ApprovalRisk;
  id: string;
  category: string;
  text: string;
  until: string | null;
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

/** Ein Eintrag im Journal, der gemeinsamen Chronik des Haushalts. */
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

export const ApiConfig = z.object({
  provider: z.enum(['openai', 'gemini']),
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
  claudeAvailable?: boolean;
  provider?: 'openai' | 'gemini';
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
export type MoveChange =
  | { kind: 'user' | 'character'; content: string; previous: string }
  | { kind: 'skill'; name: string; description: string; instructions: string; previous: string }
  | { kind: 'journal'; topic: string; summary: string; details: string };
export interface MoveStatus {
  chats?: boolean;
  preview?: { id: string; changes: MoveChange[] };
  progress?: {
    completed: number;
    total: number;
    archived: string[];
    applied: number;
    skipped: number;
  };

  state:
    'unavailable' | 'idle' | 'waiting' | 'receiving' | 'sorting' | 'review' | 'done' | 'failed';
  online: boolean;
  files: string[];
  bytes: number;
  url?: string;
  password?: string;
  expires?: string;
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
  'account.api': ApiConfig.nullable(),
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
  'journal.list': z.object({
    /** Nur Einträge vor dieser Kennung (zum Nachladen älterer Einträge). */
    before: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(200).default(50),
  }),
  'journal.search': z.object({ query: z.string().max(500) }),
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
  'migration.review': z.object({ id: z.string(), accept: z.boolean() }),
  'migration.status': z.object({}),
  'migration.finish': z.object({}),
  'migration.cancel': z.object({}),
  /** Die Werkzeuge, die der Agent gerade hat. */
  'tools.list': z.object({}),
  'chat.stop': z.object({ conversationId: ObjectId }),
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
  'account.disconnect': z.object({}),
  /** Die Kontingente des Abos; `null`, wenn Claude sie gerade nicht nennt. */
  'account.usage': z.object({}),
  /** Alle Konten. Anlegen, Rollen und Einladungen nur für Administratoren. */
  'people.list': z.object({}),
  'people.create': z.object({
    username: Username,
    password: z.string().min(1).max(200),
    role: Role.default('user'),
  }),
  /**
   * Entfernt ein Konto mit seinen Gesprächen und dem Wissen über die Person: das eigene
   * oder, als Administrator, ein fremdes. Das letzte Konto zu entfernen setzt Jarv-OS zurück.
   */
  'people.remove': z.object({ id: z.string().min(1).max(100) }),
  'people.setRole': z.object({ id: z.string().min(1).max(100), role: Role }),
  /** Erzeugt einen Einladungslink für ein neues Konto mit dieser Rolle. */
  'people.invite': z.object({ role: Role }),
  /** Setzt Jarv-OS auf Werkseinstellungen zurück und startet neu; nur für Administratoren. */
  'system.reset': z.object({ confirmation: z.literal('reset') }),
  /** Speichert das eigene Profil. */
  'profile.write': Profile,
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
  /** Zeigt das Passwort eines Eintrags; nur für die Person, der er gehört. */
  'vault.reveal': z.object({ id: z.string().min(1).max(100) }),
  /** Beantwortet die Bitte des Agenten um ein Passwort; `null` lehnt ab. */
  'vault.answer': z.object({
    id: ObjectId,
    secret: z.string().min(1).max(4000).nullable(),
    username: z.string().trim().max(200).optional(),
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
  'journal.list': JournalEntry[];
  'journal.search': JournalEntry[];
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
  'chat.stop': null;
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
  'people.list': Person[];
  'people.create': Person;
  'people.remove': null;
  'people.setRole': Person;
  'people.invite': Invite;
  'system.reset': null;
  'profile.write': Person;
  'onboarding.finish': Person;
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
  'workspace.write': null;
  'workspace.mkdir': null;
  'workspace.delete': null;
}

export const RpcMethodSchema = z.enum(Object.keys(rpcMethods) as [RpcMethod, ...RpcMethod[]]);

/** Bereiche außerhalb der Objekte, deren Änderung der Core allen Clients meldet. */
export const Topic = z.enum([
  'memory',
  'journal',
  'skills',
  'account',
  'access',
  'workspace',
  'commands',
  'vault',
  'browser',
]);
export type Topic = z.infer<typeof Topic>;

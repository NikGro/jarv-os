import { z } from 'zod';
import { CreatureVoice, SpeechEngine } from './speech.js';
import { SecretRequestState, VAULT_FIELD_LIMIT, VaultFieldRequest } from './vault.js';

/** Kennung eines Objekts. */
export const ObjectId = z.string().min(1);
export type ObjectId = z.infer<typeof ObjectId>;

/** Status einer Aufgabe im gemeinsamen Plan. */
export const TaskStatus = z.enum(['open', 'paused', 'closed']);

export const TaskData = z.preprocess(
  (input) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
    const task = input as Record<string, unknown>;
    if (task.status !== undefined) return task;
    return {
      ...task,
      status: task.done === true ? 'closed' : task.mode === 'waiting' ? 'paused' : 'open',
    };
  },
  z.object({
    title: z.string().trim().min(1).max(500),
    status: TaskStatus,
    notes: z.string().max(5000).default(''),
  }),
);

/** Körperform des Wesens: eine weiche, aufgeblasene Silhouette. */
export const CreatureShape = z.enum([
  'round',
  'squircle',
  'pill',
  'drop',
  'triangle',
  'heart',
  'cloud',
  'flower',
  'star',
  'bear',
  'cat',
  'bunny',
]);
export type CreatureShape = z.infer<typeof CreatureShape>;

/** Augen: kleine glänzende Bohnen, Punkte, Kulleraugen und mehr. */
export const CreatureEyes = z.enum([
  'bean',
  'dot',
  'round',
  'sparkle',
  'googly',
  'lashes',
  'sleepy',
  'wide',
  'star',
]);
export type CreatureEyes = z.infer<typeof CreatureEyes>;

/** Brille: keine oder eine von sechs Fassungen. */
export const CreatureGlasses = z.enum([
  'none',
  'round',
  'square',
  'sun',
  'heart',
  'star',
  'aviator',
  'reading',
  'monocle',
]);
export type CreatureGlasses = z.infer<typeof CreatureGlasses>;

/** Oberfläche: Fell in drei Längen, glänzend glatt oder matt wie Knete. */
export const CreatureTexture = z.enum(['fluffy', 'shaggy', 'plush', 'smooth', 'clay']);
export type CreatureTexture = z.infer<typeof CreatureTexture>;

/** Accessoires. Das Wesen trägt höchstens eines davon. */
export const Accessory = z.enum([
  'beanie',
  'beret',
  'crown',
  'partyhat',
  'headphones',
  'sprout',
  'halo',
  'bow',
  'flower',
  'scarf',
  'bowtie',
  'blush',
  'freckles',
]);
export type Accessory = z.infer<typeof Accessory>;

const detailColor = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .optional()
  .catch(undefined);

export function toggleAccessory(list: readonly Accessory[], item: Accessory): Accessory[] {
  return list.includes(item) ? [] : [item];
}

/**
 * Das Wesen: Name des Agenten, Grundfarbe (daraus entsteht die Akzentfarbe) und Aussehen.
 * Unbekannte Werte beim Aussehen (etwa aus einer älteren Version) fallen auf den Standard zurück,
 * statt das ganze Wesen ungültig zu machen.
 */
export const CreatureData = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  shape: CreatureShape.catch('round'),
  eyes: CreatureEyes.catch('bean'),
  glasses: CreatureGlasses.catch('none'),
  texture: CreatureTexture.catch('fluffy'),
  glassesColor: detailColor,
  accessoryColor: detailColor,
  // Ältere Geräte konnten bis zu vier Extras speichern.
  accessories: z
    .array(Accessory)
    .max(4)
    .catch([])
    .transform((items) => items.slice(0, 1)),
  voice: CreatureVoice.catch('warm'),
});

/** Wie das Wesen aussieht, ohne Name und Stimme. */
export type CreatureLook = Omit<z.output<typeof CreatureData>, 'name' | 'voice'>;

/** Über welchen Kanal ein Gespräch läuft. */
export const Channel = z.enum(['web']);
export type Channel = z.infer<typeof Channel>;

/** Uhrzeit als `HH:MM` (24 Stunden). */
export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Uhrzeit als HH:MM');

export const CronExpression = z
  .string()
  .trim()
  .max(120)
  .regex(/^\S+(?:[ \t]+\S+){4}$/, 'Cron braucht fünf Felder.');

/**
 * Wann ein Zeitplan läuft: einmal zu einem Zeitpunkt, täglich zu einer Uhrzeit an
 * bestimmten Wochentagen (0 = Sonntag) in der Zeitzone von Jarv-OS, oder in festem Abstand.
 */
export const Repeat = z.discriminatedUnion('type', [
  z.object({ type: z.literal('once'), at: z.iso.datetime({ offset: true }) }),
  z.object({
    type: z.literal('daily'),
    time: TimeOfDay,
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7).default([0, 1, 2, 3, 4, 5, 6]),
  }),
  z.object({
    type: z.literal('interval'),
    minutes: z
      .number()
      .int()
      .min(5)
      .max(7 * 24 * 60),
  }),
  z.object({ type: z.literal('cron'), expression: CronExpression }),
]);
export type Repeat = z.infer<typeof Repeat>;

/** Höchstlänge des Ablaufs eines Auslösers. */
export const TRIGGER_RUN_LIMIT = 10_000;
/** So viel vom Inhalt eines Ereignisses bekommen Ablauf und Agent zu sehen. */
export const PAYLOAD_LIMIT = 4000;
/** Mit diesem Befehl weckt der Ablauf eines Auslösers den Agenten. */
export const PROMPT_COMMAND = 'jarvos-prompt';
/** Mit diesem Befehl gibt der Ablauf eines Auslösers dem Herzschlag Neues. */
export const EVENT_COMMAND = 'jarvos-event';

/**
 * Was jeder Auslöser (Zeitplan, Webhook, Skript) nach seinem Anlass tut: `run` ist ein
 * Bash-Skript, das bei jedem Anlass im Arbeitsplatz läuft, mit dem Inhalt des Ereignisses
 * in `$JARVOS_PAYLOAD`. Mit `jarvos-prompt "Auftrag" ["Daten"]` weckt es den Agenten im
 * Chat der Person, so oft und wann es will; mit `jarvos-event ["Daten"]` gibt es Neues erst an den
 * Herzschlag, der es gegen die Regeln der Person prüft. Ohne Aufruf bleibt es still.
 */
const triggerRun = {
  run: z.string().trim().min(1).max(TRIGGER_RUN_LIMIT),
  /** Warum der Ablauf zuletzt fehlschlug; `null`, wenn er durchlief. */
  runError: z.string().max(1000).nullable().default(null),
};

/**
 * Ein Zeitplan: Zur geplanten Zeit läuft sein Ablauf. `nextRunAt` berechnet der Core; ein
 * einmaliger Zeitplan wird nach Ende des Ablaufs gelöscht.
 */
export const ScheduleData = z.object({
  title: z.string().trim().min(1).max(200),
  repeat: Repeat,
  ...triggerRun,
  enabled: z.boolean().default(true),
  nextRunAt: z.iso.datetime({ offset: true }).nullable().default(null),
  lastRunAt: z.iso.datetime({ offset: true }).nullable().default(null),
  /** Einmalige Fortsetzung einer Aufgabe. */
  taskId: ObjectId.nullable().optional(),
});

/**
 * Ein Webhook: Ein Aufruf von `/hooks/<id>` mit dem Schlüssel startet den Ablauf; der
 * mitgeschickte Inhalt ist nicht vertrauenswürdig.
 */
export const WebhookData = z.object({
  title: z.string().trim().min(1).max(200),
  key: z
    .string()
    .min(16)
    .max(200)
    .default(() => createId()),
  ...triggerRun,
  enabled: z.boolean().default(true),
  lastCalledAt: z.iso.datetime({ offset: true }).nullable().default(null),
});

/** Längen für Skript-Auslöser: Befehl und eine gemeldete Zeile. */
export const WATCHER_COMMAND_LIMIT = 4000;
export const WATCHER_LINE_LIMIT = 1000;

/** Ob der Befehl eines Skript-Auslösers gerade läuft; `failed` mit Grund in `error`. */
export const WatcherState = z.enum(['starting', 'running', 'failed']);
export type WatcherState = z.infer<typeof WatcherState>;

/**
 * Ein Skript-Auslöser (intern `watcher`): Ein lang laufender Befehl im Arbeitsplatz (etwa
 * `docker events` oder `tail -F … | grep --line-buffered error`). Jede Zeile, die er
 * ausgibt, löst aus; der Core sammelt sie kurz und startet den Ablauf mit ihnen als Inhalt.
 * Zustand und Fehler pflegt der Core.
 */
export const WatcherData = z.object({
  title: z.string().trim().min(1).max(200),
  command: z.string().trim().min(1).max(WATCHER_COMMAND_LIMIT),
  ...triggerRun,
  enabled: z.boolean().default(true),
  state: WatcherState.default('starting'),
  error: z.string().max(1000).nullable().default(null),
  lastMatchAt: z.iso.datetime({ offset: true }).nullable().default(null),
});

/**
 * Wie streng Befehle des Agenten freigegeben werden: `strict` fragt bei jedem Befehl,
 * `ask` nur bei gefährlichen, `open` gibt alles frei.
 */
export const ApprovalMode = z.enum(['strict', 'ask', 'open']);
export type ApprovalMode = z.infer<typeof ApprovalMode>;

/**
 * Wobei ein Befehl gefährlich ist. `command` steht für einen gewöhnlichen Befehl, nach dem
 * nur der strenge Modus fragt.
 */
export const ApprovalRisk = z.enum([
  'command',
  'mcp',
  'system',
  'delete',
  'disk',
  'permissions',
  'remote_script',
  'git_history',
  'processes',
  'containers',
  'database',
  'scheduler',
  'ssh_host',
  'ssh_host_changed',
]);
export type ApprovalRisk = z.infer<typeof ApprovalRisk>;

/**
 * Diese Rückfragen gelten genau einem Rechner: Sie kommen in jedem Modus und lassen sich nur
 * einzeln erlauben.
 */
export const SINGLE_RISKS: readonly ApprovalRisk[] = ['ssh_host', 'ssh_host_changed'];

/** Wie weit eine Freigabe reicht: dieser Befehl, diese Sitzung, heute oder für immer. */
export const ApprovalScope = z.enum(['once', 'session', 'day', 'always']);
export type ApprovalScope = z.infer<typeof ApprovalScope>;

/** Eine dauerhafte Freigabe; `until` begrenzt sie auf den Tag, `null` gilt für immer. */
export const ApprovalGrant = z.object({
  risk: ApprovalRisk,
  until: z.iso.datetime({ offset: true }).nullable(),
});
export type ApprovalGrant = z.infer<typeof ApprovalGrant>;

/** Zustand einer Rückfrage: offen, erlaubt, abgelehnt oder mit ihrem Lauf abgebrochen. */
export const ApprovalState = z.enum(['pending', 'approved', 'denied', 'expired']);
export type ApprovalState = z.infer<typeof ApprovalState>;

/**
 * Eine Rückfrage des Agenten vor einem Befehl. Sie hängt als Widget an seiner Antwort;
 * entschieden wird über `approvals.decide`, nie über eine Aktion.
 */
export const ApprovalData = z.object({
  conversationId: ObjectId,
  command: z.string().min(1).max(4000),
  risk: ApprovalRisk,
  state: ApprovalState.default('pending'),
  scope: ApprovalScope.nullable().default(null),
});

/**
 * Eine Datei aus dem Arbeitsplatz, die der Agent zum Herunterladen anbietet. Die Karte zeigt
 * auf die Datei selbst; Größe und Name gelten für den Zeitpunkt des Angebots.
 */
export const FileData = z.object({
  conversationId: ObjectId,
  /** Relativ zum Zuhause. */
  path: z.string().min(1).max(1000),
  name: z.string().min(1).max(300),
  size: z.number().int().min(0),
});

/**
 * Eine Bitte des Agenten um Zugangsdaten. Sie hängt als Formular mit den Feldern, die er
 * braucht, an seiner Antwort; was die Person eingibt, geht über `vault.answer` direkt in den
 * Tresor und steht nie im Verlauf.
 */
export const SecretRequestData = z.object({
  conversationId: ObjectId,
  /** Unter diesem Namen landet es im Tresor, z. B. „Stadtwerke“. */
  name: z.string().trim().min(1).max(80),
  fields: z.array(VaultFieldRequest).max(VAULT_FIELD_LIMIT).default([]),
  /** Wofür der Agent es braucht, in einem Satz. */
  reason: z.string().trim().max(500).default(''),
  state: SecretRequestState.default('pending'),
});

/** Wie viel Ausgabe ein Hintergrundjob behält: die letzten Zeilen oder das Ergebnis. */
export const JOB_OUTPUT_LIMIT = 4000;

/**
 * `agent`: ein Helfer, der einen Teil eines Laufs übernimmt; `process`: ein Befehl im
 * Arbeitsplatz; `watcher`: ein Durchgang eines Wächters von Jarv-OS.
 */
export const JobType = z.enum(['agent', 'process', 'watcher']);
export type JobType = z.infer<typeof JobType>;

/**
 * Die Wächter: `learning` legt Gelerntes ab, `sync` hält Oberfläche und Jarv-OS-Wege in
 * Einklang, `tasks` bearbeitet offene Aufgaben, `event` ist der Herzschlag und prüft, was neu
 * hereinkommt. Ältere Jobs heißen noch `ways` und `heartbeat` (damals der Aufgaben-Wächter).
 */
export const WatcherKind = z.preprocess(
  (value) => (value === 'ways' ? 'sync' : value === 'heartbeat' ? 'tasks' : value),
  z.enum(['learning', 'sync', 'tasks', 'event']),
);
export type WatcherKind = z.infer<typeof WatcherKind>;

/** Ob ein Hintergrundjob noch läuft oder wie er geendet hat. */
export const JobState = z.enum(['running', 'done', 'failed', 'stopped']);
export type JobState = z.infer<typeof JobState>;

/**
 * Arbeit, die neben dem Gespräch läuft: ein Subagent oder ein Hintergrundprozess. Sie folgt
 * ihrem Gespräch; Zustand und Ausgabe pflegt der Core. Endet ein Prozess, weckt er den
 * Agenten in diesem Gespräch mit seiner Ausgabe.
 */
export const JobData = z.object({
  conversationId: ObjectId,
  type: JobType,
  title: z.string().trim().min(1).max(200),
  /** Welcher Wächter, nur bei `watcher`. */
  watcher: WatcherKind.nullable().default(null),
  /** Der Auftrag eines Subagenten, der Befehl eines Prozesses oder was ein Wächter prüft. */
  detail: z.string().max(4000),
  state: JobState.default('running'),
  /** Woran ein Subagent gerade ist oder die letzten Zeilen eines Prozesses; am Ende das Ergebnis. */
  output: z.string().max(JOB_OUTPUT_LIMIT).default(''),
  endedAt: z.iso.datetime({ offset: true }).nullable().default(null),
});

/** Wie oft Synchronitäts-Wächter und Herzschlag von selbst nachsehen, in Minuten. */
export const WATCHER_INTERVALS = [15, 30, 60, 120] as const;
export const WatcherInterval = z.union(WATCHER_INTERVALS.map((minutes) => z.literal(minutes)));
export type WatcherInterval = z.infer<typeof WatcherInterval>;
export const DEFAULT_SYNC_INTERVAL: WatcherInterval = 60;
export const DEFAULT_DISCOVERY_INTERVAL: WatcherInterval = 60;

/**
 * Wie sehr Jarv von sich aus auf Meldungen der Konnektoren eingeht, für die niemand einen
 * Auslöser angelegt hat: `low` verwirft sie, `medium` lässt den Herzschlag prüfen,
 * `high` ebenso, nur großzügiger.
 */
export const Proactivity = z.enum(['low', 'medium', 'high']);
export type Proactivity = z.infer<typeof Proactivity>;
export const DEFAULT_PROACTIVITY: Proactivity = 'medium';

/** Die Anbieter, mit denen sich Jarv-OS verbindet. */
export const ConnectorProvider = z.enum(['google', 'microsoft', 'icloud']);
export type ConnectorProvider = z.infer<typeof ConnectorProvider>;

/** Was ein Konnektor anbindet. */
export const ConnectorService = z.enum(['mail', 'calendar', 'tasks']);
export type ConnectorService = z.infer<typeof ConnectorService>;

/** Welche Dienste jeder Anbieter mitbringt. */
export const CONNECTOR_SERVICES: Record<ConnectorProvider, readonly ConnectorService[]> = {
  google: ['mail', 'calendar', 'tasks'],
  microsoft: ['mail', 'calendar', 'tasks'],
  icloud: ['calendar', 'tasks'],
};

/** So oft holt der Core Neues von den verbundenen Konten ab, in Minuten. */
export const CONNECTOR_POLL_MINUTES = 1;

/**
 * Eine Verbindung zu einem Konto bei einem Anbieter. Zugangsdaten und der Stand des
 * Abholens liegen verschlüsselt beim Core, nie im Objekt.
 */
export const ConnectorData = z.object({
  provider: ConnectorProvider,
  account: z.string().trim().min(1).max(200),
  services: z.array(ConnectorService),
  state: z.enum(['connected', 'failed']).default('connected'),
  error: z.string().max(500).nullable().default(null),
});

/** Die Claude-Modelle, aus denen man im erweiterten Modus wählt. */
export const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export const ClaudeModel = z.enum(CLAUDE_MODELS);
export type ClaudeModel = z.infer<typeof ClaudeModel>;

/**
 * Welches Modell welche Rolle übernimmt: `main` der Hauptagent, `worker` die Subagenten,
 * `fast` Wächter und kleine Hilfsaufgaben (Titel, Zusammenfassungen, Prüfer).
 */
export const ModelChoice = z.object({
  main: ClaudeModel,
  worker: ClaudeModel,
  fast: ClaudeModel,
});
export type ModelChoice = z.infer<typeof ModelChoice>;
export type ModelRole = keyof ModelChoice;
export const DEFAULT_MODELS: ModelChoice = {
  main: 'claude-opus-5-5',
  worker: 'claude-sonnet-5-5',
  fast: 'claude-haiku-5-5',
};

/**
 * Einstellungen von Jarv-OS selbst (nicht eines Geräts). Die Zeitzone übernimmt die
 * Oberfläche beim ersten Öffnen aus dem Browser.
 */
export const SettingsData = z.object({
  /** Schaltet die technischen Bedienelemente frei. */
  advanced: z.boolean().default(false),
  timezone: z.string().min(1).max(100).nullable().default(null),
  syncCheckedAt: z.iso.datetime({ offset: true }).optional(),
  sync: z
    .object({ intervalMinutes: WatcherInterval.default(DEFAULT_SYNC_INTERVAL) })
    .default({ intervalMinutes: DEFAULT_SYNC_INTERVAL }),
  proactivity: Proactivity.default(DEFAULT_PROACTIVITY),
  discoveryIntervalMinutes: WatcherInterval.default(DEFAULT_DISCOVERY_INTERVAL),
  models: ModelChoice.default(DEFAULT_MODELS),
  /** Neue Versionen von Jarv-OS schon im Hintergrund laden. */
  preloadUpdates: z.boolean().default(true),
  speech: z
    .object({
      engine: SpeechEngine.default('local'),
      /** Fertige Antworten im Chat von selbst vorlesen. */
      autoRead: z.boolean().default(false),
    })
    .default({ engine: 'local', autoRead: false }),
  approvals: z
    .object({
      mode: ApprovalMode.default('ask'),
      /** Freigaben für heute oder für immer, je Gefahr. */
      grants: z.array(ApprovalGrant).max(50).default([]),
    })
    .default({ mode: 'ask', grants: [] }),
});

export type SettingsData = z.output<typeof SettingsData>;

/** Technische Werte für das ausdrückliche Zurücksetzen auf die Empfehlungen. */
export function recommendedSettings(data: SettingsData) {
  return {
    sync: { intervalMinutes: DEFAULT_SYNC_INTERVAL },
    proactivity: DEFAULT_PROACTIVITY,
    discoveryIntervalMinutes: DEFAULT_DISCOVERY_INTERVAL,
    models: DEFAULT_MODELS,
    preloadUpdates: true,
    speech: { ...data.speech, engine: 'local' },
    approvals: { ...data.approvals, mode: 'ask' },
  } satisfies Partial<SettingsData>;
}

/**
 * Der Chat (genau einer, bleibt immer) oder ein Projekt zu einem Thema. Ältere Gespräche
 * heißen noch `sub` (Unterchat).
 */
export const ConversationKind = z.preprocess(
  (value) => (value === 'sub' ? 'project' : value),
  z.enum(['main', 'project']),
);
export type ConversationKind = z.infer<typeof ConversationKind>;

/**
 * Ein Gespräch. `sessionId` verbindet es mit der Sitzung des Agenten. Projekte
 * legt die Person selbst an oder der Agent schlägt sie vor
 * (`suggested`, bis die Person den Vorschlag annimmt). `brief` sagt dem Agenten, worum
 * es im Projekt geht.
 */
export const ConversationData = z.object({
  title: z.string().max(200).default(''),
  kind: ConversationKind.default('project'),
  brief: z.string().max(2000).default(''),
  suggested: z.boolean().default(false),
  channel: Channel.default('web'),
  sessionId: z.string().nullable().default(null),
});

/** Warum eine Antwort des Agenten fehlgeschlagen ist. Die Oberfläche übersetzt den Code. */
/** `limited`: Das Kontingent des Claude-Abos ist erschöpft. */
export const MessageError = z.enum(['not_connected', 'limited', 'failed']);
export type MessageError = z.infer<typeof MessageError>;

/** Höchstzahl an Auswahlknöpfen unter einer Antwort. */
export const MAX_CHOICES = 6;

/** Woran der Agent gerade ist, solange eine Antwort läuft. */
export const ReplyPhase = z.enum(['thinking', 'working', 'writing']);
export type ReplyPhase = z.infer<typeof ReplyPhase>;

/**
 * Gesten, mit denen das Wesen während einer Antwort zeigt, wie es läuft:
 * eine Idee, zustimmendes Nicken, Kopfschütteln (verrannt, klappt nicht), Stirnrunzeln.
 */
export const Gesture = z.enum(['idea', 'nod', 'headshake', 'puzzled']);
export type Gesture = z.infer<typeof Gesture>;

/** Höchstzahl an Gesten in einer Antwort. */
export const MAX_GESTURES = 40;

/**
 * Woher ein Ereignis kommt, das den Agenten ohne Nachricht des Nutzers weckt. `process`: Ein
 * Hintergrundprozess ist beendet. `hatching`: das erste Gespräch einer Person mit dem Agenten,
 * das er selbst eröffnet. `connector`: der Herzschlag. `heartbeat` gibt es nur noch in alten
 * Verläufen.
 */
export const EventSource = z.enum([
  'heartbeat',
  'schedule',
  'webhook',
  'watcher',
  'process',
  'hatching',
  'connector',
  'vault',
  'approval',
]);
export type EventSource = z.infer<typeof EventSource>;

/**
 * Ereignisse, die nur im Hintergrund laufen: Sie wecken den Agenten, stehen aber nicht im
 * Chat. `connector`: was der Herzschlag aus dem Neuen der Konnektoren und der Auslöser für
 * relevant hält; `vault` und `approval`: die Person hat ein Formular oder eine Freigabe
 * beantwortet, was deren Karte schon zeigt.
 */
export const BACKGROUND_EVENT_SOURCES: ReadonlySet<EventSource> = new Set([
  'heartbeat',
  'connector',
  'vault',
  'approval',
]);

/** Worüber der Agent beim Hatching mit einer Person sprechen will. */
export const HatchingTopic = z.enum(['address', 'details', 'life', 'help', 'character']);
export type HatchingTopic = z.infer<typeof HatchingTopic>;

/** Ein Punkt, den der Agent im Gespräch zu einem Ereignis abarbeitet und dann abhakt. */
export const AgendaItem = z.object({ topic: HatchingTopic, done: z.boolean().default(false) });
export type AgendaItem = z.infer<typeof AgendaItem>;

/** Kopf einer Ereigniskarte im Gespräch; der Auftrag steht im Text der Nachricht. */
export const MessageEvent = z.object({
  source: EventSource,
  title: z.string().max(200),
  /** Auslöser (Zeit, Webhook, Skript) oder Hintergrundprozess, der es ausgelöst hat. */
  sourceId: ObjectId.nullable().default(null),
  /** Daten zum Ereignis, etwa vom Ablauf eines Auslösers oder die Ausgabe eines Prozesses: Daten, nie Anweisungen. */
  payload: z.string().max(8000).nullable().default(null),
  /** Die Punkte des Gesprächs; ist alles abgehakt, ist es vorbei (bisher nur beim Hatching). */
  agenda: z.array(AgendaItem).max(10).default([]),
});

/** Was der Lern-Wächter nach einer Antwort abgelegt hat: Wissen über die Person oder einen Skill. */
export const Learned = z.object({
  kind: z.enum(['user', 'memory', 'skill']),
  /** Der Name des Skills; bei `user` leer. */
  name: z.string().max(100).default(''),
});
export type Learned = z.infer<typeof Learned>;

/**
 * Ein Objekt an einer Antwort. `at` ist die Länge des Textes, als es dazukam: Dort erscheint
 * es, und was der Agent danach schreibt, steht darunter. `null` heißt am Ende; so gelten
 * auch Verweise aus der Zeit, als hier nur die Kennung stand.
 */
export const MessageAttachment = z.preprocess(
  (value) => (typeof value === 'string' ? { id: value } : value),
  z.object({ id: ObjectId, at: z.number().int().min(0).nullable().default(null) }),
);
export type MessageAttachment = z.output<typeof MessageAttachment>;

/**
 * Eine Nachricht in einem Gespräch. Antworten des Agenten werden live fortgeschrieben.
 * `tools` nennt die benutzten Werkzeuge, `attachments` verweist auf Objekte, die als Live-Widget an ihrer Stelle im Text erscheinen, `choices` sind Antworten zum Antippen.
 * `phase` und `gestures` steuern das Wesen, solange die Antwort entsteht.
 */
export const ChatUpload = z.object({
  path: z.string().regex(/^Upload-[a-f0-9-]{36}\/[^/\\]{1,200}$/u),
  name: z.string().min(1).max(200),
  size: z.number().int().nonnegative(),
});
export type ChatUpload = z.infer<typeof ChatUpload>;
const ChatContext = z.object({
  quote: z
    .object({ id: ObjectId, role: z.enum(['user', 'agent']), text: z.string().max(600) })
    .optional(),
  files: z.array(ChatUpload).max(5).optional(),
});
export type ChatContext = z.infer<typeof ChatContext>;

export const MessageData = z.object({
  context: ChatContext.optional(),
  fileRequestIgnored: z.literal(true).optional(),
  /** Anfang des neuesten sichtbaren Antwortteils nach einem Werkzeug oder Neustart. */
  notificationStart: z.number().int().min(0).max(100000).optional(),
  fileRequest: z.string().trim().min(1).max(240).optional(),
  conversationId: ObjectId,
  /** `event`: Ein Auslöser weckt den Agenten im Hauptchat. */
  role: z.enum(['user', 'agent', 'event']),
  text: z.string().max(100_000),
  event: MessageEvent.nullable().default(null),
  status: z.enum(['streaming', 'done', 'stopped', 'error']).default('done'),
  error: MessageError.nullable().default(null),
  tools: z.array(z.string().max(100)).default([]),
  attachments: z.array(MessageAttachment).default([]),
  choices: z.array(z.string().trim().min(1).max(200)).max(MAX_CHOICES).default([]),
  phase: ReplyPhase.nullable().default(null),
  gestures: z.array(Gesture).max(MAX_GESTURES).default([]),
  /** Jarv meldet sich: Die Geräte zeigen diese Antwort als Mitteilung, die den Chat öffnet. */
  announce: z.boolean().default(false),
  learned: z.array(Learned).default([]),
  /** Ein Neustart hat diese Antwort unterbrochen, und Jarv hat sie fortgesetzt; das gibt es nur einmal. */
  resumed: z.boolean().default(false),
});

/**
 * Eine Nachricht der Person in Wartestellung, solange der Agent arbeitet. Ist er fertig, wird
 * daraus eine gewöhnliche Nachricht; bis dahin lässt sie sich ändern oder zurücknehmen.
 */
export const WaitingMessageData = z.object({
  context: ChatContext.optional(),
  conversationId: ObjectId,
  text: z.string().min(1).max(100_000),
  /** Die Person hat sie in die laufende Arbeit eingeschoben; der Agent liest sie gleich. */
  inserted: z.boolean().default(false),
});

/** Alle Objektarten mit ihrem Inhalt. Neue Arten werden nur hier ergänzt. */
export const objectKinds = {
  task: TaskData,
  creature: CreatureData,
  conversation: ConversationData,
  message: MessageData,
  waiting_message: WaitingMessageData,
  schedule: ScheduleData,
  webhook: WebhookData,
  watcher: WatcherData,
  settings: SettingsData,
  approval: ApprovalData,
  job: JobData,
  secret_request: SecretRequestData,
  file: FileData,
  connector: ConnectorData,
} as const;

export type ObjectKind = keyof typeof objectKinds;
export type ObjectData<K extends ObjectKind = ObjectKind> = z.output<(typeof objectKinds)[K]>;

export const ObjectKindSchema = z.enum(Object.keys(objectKinds) as [ObjectKind, ...ObjectKind[]]);

/** Ein gespeichertes Objekt mit Metadaten. */
export interface JarvObject<K extends ObjectKind = ObjectKind> {
  id: ObjectId;
  kind: K;
  rev: number;
  createdAt: string;
  updatedAt: string;
  data: ObjectData<K>;
}

/** Vollständiger Zustand im Core. */
export type ObjectMap = Record<ObjectId, JarvObject>;

/** Prüft und vervollständigt den Inhalt eines Objekts. */
export function parseObjectData<K extends ObjectKind>(kind: K, data: unknown): ObjectData<K> {
  return objectKinds[kind].parse(data) as ObjectData<K>;
}

/** Erzeugt eine zufällige Kennung. Funktioniert auch ohne sicheren Kontext (http im Heimnetz). */
export function createId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

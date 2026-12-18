import { z } from 'zod';
import { CreatureVoice, SpeechEngine } from './speech.js';
import { SecretRequestState } from './vault.js';

/** Kennung eines Objekts. */
export const ObjectId = z.string().min(1);
export type ObjectId = z.infer<typeof ObjectId>;

/** Eine Aufgabe: Bezeichnung und Inhalt. Offene Aufgaben greift der Herzschlag auf. */
/**
 * Wer an einer offenen Aufgabe arbeitet: gemeinsam im Gespräch, ein Helfer im Hintergrund
 * oder niemand, weil sie auf die Person wartet.
 */
export const TaskMode = z.enum(['together', 'background', 'waiting']);
export type TaskMode = z.infer<typeof TaskMode>;

export const TaskData = z.object({
  title: z.string().trim().min(1).max(500),
  done: z.boolean().default(false),
  notes: z.string().max(5000).default(''),
  mode: TaskMode.default('together'),
  /** Die Person, für die die Aufgabe da ist. Ohne: für alle. */
  owner: z.string().nullable().default(null),
});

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

/** Accessoires. Jedes sitzt an einer Stelle; pro Stelle passt eines. */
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

export const accessorySlots = {
  beanie: 'head',
  beret: 'head',
  crown: 'head',
  partyhat: 'head',
  headphones: 'head',
  sprout: 'head',
  halo: 'head',
  bow: 'side',
  flower: 'side',
  scarf: 'neck',
  bowtie: 'neck',
  blush: 'face',
  freckles: 'face',
} as const satisfies Record<Accessory, string>;
export type AccessorySlot = (typeof accessorySlots)[Accessory];
export const ACCESSORY_SLOTS = 4;

/** Legt ein Accessoire an oder ab. Ein neues ersetzt, was an derselben Stelle sitzt. */
export function toggleAccessory(list: readonly Accessory[], item: Accessory): Accessory[] {
  if (list.includes(item)) return list.filter((other) => other !== item);
  return [...list.filter((other) => accessorySlots[other] !== accessorySlots[item]), item];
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
  accessories: z
    .array(Accessory)
    .max(ACCESSORY_SLOTS)
    .refine(
      (list) => new Set(list.map((item) => accessorySlots[item])).size === list.length,
      'Pro Stelle passt nur ein Accessoire',
    )
    .catch([]),
  voice: CreatureVoice.catch('warm'),
});

/** Wie das Wesen aussieht, ohne Name und Stimme. */
export type CreatureLook = Omit<z.output<typeof CreatureData>, 'name' | 'voice'>;

/** Über welchen Kanal ein Gespräch läuft. */
export const Channel = z.enum(['web']);
export type Channel = z.infer<typeof Channel>;

/** Uhrzeit als `HH:MM` (24 Stunden). */
export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Uhrzeit als HH:MM');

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
]);
export type Repeat = z.infer<typeof Repeat>;

/** Höchstlänge des Filter-Skripts eines Auslösers. */
export const TRIGGER_SCRIPT_LIMIT = 4000;
/** So viel vom Inhalt eines Webhooks, Beobachters oder Filter-Skripts bekommt der Agent zu sehen. */
export const PAYLOAD_LIMIT = 4000;
/** Längste Verzögerung eines Auslösers: ein Tag. */
export const TRIGGER_DELAY_LIMIT = 24 * 60;

/**
 * Die Bausteine, die jeder Auslöser (Zeitplan, Webhook, Beobachter) zwischen Ereignis und
 * Agent schalten kann:
 * - `script`: ein Filter-Skript im Arbeitsplatz. Es bekommt den Inhalt des Ereignisses in
 *   `$JARVOS_PAYLOAD`. Gibt es nichts aus, endet der Durchgang still; sonst ersetzt seine
 *   Ausgabe den Inhalt.
 * - `delayMinutes`: so lange wartet der Auslöser danach, bevor er den Agenten weckt.
 *   Die wartende Weckung steht in `pending` und übersteht einen Neustart.
 */
const triggerSteps = {
  script: z.string().trim().min(1).max(TRIGGER_SCRIPT_LIMIT).nullable().default(null),
  /** Warum das Filter-Skript zuletzt fehlschlug; `null`, wenn es durchlief. */
  scriptError: z.string().max(1000).nullable().default(null),
  delayMinutes: z.number().int().min(0).max(TRIGGER_DELAY_LIMIT).default(0),
  pending: z
    .object({
      at: z.iso.datetime({ offset: true }),
      payload: z.string().max(PAYLOAD_LIMIT).nullable(),
    })
    .nullable()
    .default(null),
};

/**
 * Ein Zeitplan: Zur geplanten Zeit bekommt der Agent den Auftrag im Hauptgespräch.
 * `nextRunAt` berechnet der Core; ein einmaliger Zeitplan schaltet sich danach ab.
 */
export const ScheduleData = z.object({
  title: z.string().trim().min(1).max(200),
  instruction: z.string().trim().min(1).max(4000),
  repeat: Repeat,
  ...triggerSteps,
  enabled: z.boolean().default(true),
  nextRunAt: z.iso.datetime({ offset: true }).nullable().default(null),
  lastRunAt: z.iso.datetime({ offset: true }).nullable().default(null),
  /** Die Person, in deren Hauptchat der Zeitplan weckt. */
  owner: z.string().nullable().default(null),
});

/**
 * Ein Webhook: Ein Aufruf von `/hooks/<id>` mit dem Schlüssel weckt den Agenten mit dem
 * Auftrag; der mitgeschickte Inhalt kommt als nicht vertrauenswürdige Daten dazu.
 */
export const WebhookData = z.object({
  title: z.string().trim().min(1).max(200),
  instruction: z.string().trim().min(1).max(4000),
  key: z
    .string()
    .min(16)
    .max(200)
    .default(() => createId()),
  ...triggerSteps,
  enabled: z.boolean().default(true),
  lastCalledAt: z.iso.datetime({ offset: true }).nullable().default(null),
  /** Die Person, in deren Hauptchat der Webhook weckt. */
  owner: z.string().nullable().default(null),
});

/** Längen für Beobachter: Befehl, Filter und eine gemeldete Zeile. */
export const WATCHER_COMMAND_LIMIT = 2000;
export const WATCHER_PATTERN_LIMIT = 500;
export const WATCHER_LINE_LIMIT = 1000;

/** Ob der Befehl eines Beobachters gerade läuft; `failed` mit Grund in `error`. */
export const WatcherState = z.enum(['starting', 'running', 'failed']);
export type WatcherState = z.infer<typeof WatcherState>;

/**
 * Ein Beobachter: Ein lang laufender Befehl im Arbeitsplatz (etwa `docker events` oder
 * `tail -F`), dessen Ausgabe durch einen Filter (`grep -E`) läuft. Passende Zeilen wecken
 * den Agenten mit dem Auftrag; die Zeilen kommen als nicht vertrauenswürdige Daten dazu.
 * Zustand und Fehler pflegt der Core.
 */
export const WatcherData = z.object({
  title: z.string().trim().min(1).max(200),
  instruction: z.string().trim().min(1).max(4000),
  command: z.string().trim().min(1).max(WATCHER_COMMAND_LIMIT),
  /** Erweiterter regulärer Ausdruck wie bei `grep -E`. */
  pattern: z.string().min(1).max(WATCHER_PATTERN_LIMIT),
  ignoreCase: z.boolean().default(false),
  ...triggerSteps,
  enabled: z.boolean().default(true),
  state: WatcherState.default('starting'),
  error: z.string().max(1000).nullable().default(null),
  lastMatchAt: z.iso.datetime({ offset: true }).nullable().default(null),
  /** Die Person, in deren Hauptchat der Beobachter weckt. */
  owner: z.string().nullable().default(null),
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
  'delete',
  'disk',
  'permissions',
  'remote_script',
  'git_history',
  'processes',
  'containers',
  'database',
  'scheduler',
]);
export type ApprovalRisk = z.infer<typeof ApprovalRisk>;

/** Wie weit eine Freigabe reicht: dieser Befehl, diese Sitzung, heute oder für immer. */
export const ApprovalScope = z.enum(['once', 'session', 'day', 'always']);
export type ApprovalScope = z.infer<typeof ApprovalScope>;

/** Eine dauerhafte Freigabe; `until` begrenzt sie auf den Tag, `null` gilt für immer. */
export const ApprovalGrant = z.object({
  risk: ApprovalRisk,
  until: z.iso.datetime({ offset: true }).nullable(),
});
export type ApprovalGrant = z.infer<typeof ApprovalGrant>;

/** Wie lange ein Befehl auf die Freigabe wartet, bevor er als abgelehnt gilt. */
export const APPROVAL_TIMEOUT_MS = 15 * 60_000;

/** Zustand einer Rückfrage: offen, erlaubt, abgelehnt oder ohne Antwort abgelaufen. */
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
 * Eine Bitte des Agenten um ein Passwort. Sie hängt als maskiertes Feld an seiner Antwort;
 * der Wert geht über `vault.answer` direkt in den Tresor und steht nie im Verlauf.
 */
export const SecretRequestData = z.object({
  conversationId: ObjectId,
  /** Die Person, die gefragt wird; nur sie sieht das Feld, und nur in ihrem Tresor landet es. */
  owner: z.string(),
  /** Unter diesem Namen landet es im Tresor, z. B. „Stadtwerke“. */
  name: z.string().trim().min(1).max(80),
  username: z.string().trim().max(200).default(''),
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
 * Einklang, `heartbeat` schaut auf die offene Arbeit und weckt den Agenten, `event` prüft
 * die Meldungen der Konnektoren. Ältere Jobs heißen noch `ways`.
 */
export const WatcherKind = z.preprocess(
  (value) => (value === 'ways' ? 'sync' : value),
  z.enum(['learning', 'sync', 'heartbeat', 'event']),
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

/**
 * Wie oft Herzschlag und Synchronitäts-Wächter laufen, in Minuten: wählbar im erweiterten
 * Modus, sonst schlägt der Herzschlag alle 30 Minuten und der Synchronitäts-Wächter prüft
 * jede Stunde.
 */
export const WATCHER_INTERVALS = [15, 30, 60, 120] as const;
export const WatcherInterval = z.union(WATCHER_INTERVALS.map((minutes) => z.literal(minutes)));
export type WatcherInterval = z.infer<typeof WatcherInterval>;
export const DEFAULT_HEARTBEAT_INTERVAL: WatcherInterval = 30;
export const DEFAULT_SYNC_INTERVAL: WatcherInterval = 60;

/**
 * Wie sehr Jarv von sich aus auf Meldungen der Konnektoren eingeht, für die niemand einen
 * Auslöser angelegt hat: `low` verwirft sie, `medium` lässt den Ereignis-Wächter prüfen,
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
  microsoft: ['mail', 'calendar'],
  icloud: ['calendar', 'tasks'],
};

/** So oft holt der Core Neues von den verbundenen Konten ab, in Minuten. */
export const CONNECTOR_POLL_MINUTES = 5;

/**
 * Eine Verbindung zu einem Konto bei einem Anbieter. Zugangsdaten und der Stand des
 * Abholens liegen verschlüsselt beim Core, nie im Objekt.
 */
export const ConnectorData = z.object({
  owner: z.string(),
  provider: ConnectorProvider,
  account: z.string().trim().min(1).max(200),
  services: z.array(ConnectorService),
  state: z.enum(['connected', 'failed']).default('connected'),
  error: z.string().max(500).nullable().default(null),
  lastSyncAt: z.iso.datetime({ offset: true }).nullable().default(null),
});

/** Die Claude-Modelle, aus denen man im erweiterten Modus wählt. */
export const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export const ClaudeModel = z.enum(CLAUDE_MODELS);
export type ClaudeModel = z.infer<typeof ClaudeModel>;

/**
 * Welches Modell welche Rolle übernimmt: `main` der Hauptagent, `worker` die Subagenten,
 * `fast` Wächter, Herzschlag und kleine Hilfsaufgaben (Titel, Zusammenfassungen, Prüfer).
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
 * Oberfläche beim ersten Öffnen aus dem Browser; der Herzschlag merkt sich je Person,
 * was er zuletzt gemeldet hat, damit er nicht jede halbe Stunde dasselbe weckt.
 */
export const SettingsData = z.object({
  /**
   * Erweiterter Modus für den ganzen Haushalt. Ohne ihn gelten für technische Einstellungen
   * feste Empfehlungen (siehe `effectiveSettings`), und der Arbeitsplatz ist nur zum Zuschauen.
   */
  advanced: z.boolean().default(false),
  timezone: z.string().min(1).max(100).nullable().default(null),
  heartbeat: z
    .object({
      intervalMinutes: WatcherInterval.default(DEFAULT_HEARTBEAT_INTERVAL),
      lastRunAt: z.iso.datetime({ offset: true }).nullable().default(null),
      /** Fingerabdruck der offenen Arbeit beim letzten Wecken, je Konto. */
      agendas: z.record(z.string(), z.string().max(200)).default({}),
    })
    .default({ intervalMinutes: DEFAULT_HEARTBEAT_INTERVAL, lastRunAt: null, agendas: {} }),
  sync: z
    .object({ intervalMinutes: WatcherInterval.default(DEFAULT_SYNC_INTERVAL) })
    .default({ intervalMinutes: DEFAULT_SYNC_INTERVAL }),
  proactivity: Proactivity.default(DEFAULT_PROACTIVITY),
  models: ModelChoice.default(DEFAULT_MODELS),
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
      /** Freigaben für heute oder für immer, je Gefahr; gelten für alle Personen. */
      grants: z.array(ApprovalGrant).max(50).default([]),
    })
    .default({ mode: 'ask', grants: [] }),
});

export type SettingsData = z.output<typeof SettingsData>;

/**
 * Die Einstellungen, die tatsächlich gelten: Im empfohlenen Modus fragt der Agent bei
 * gefährlichen Befehlen nach, Jarv-OS hört selbst zu und liest selbst vor, der
 * Herzschlag schaut alle 30 Minuten, der Synchronitäts-Wächter jede Stunde, die Proaktivität
 * steht auf „mittel“, und jede Rolle hat ihr empfohlenes Modell.
 */
export function effectiveSettings(data: SettingsData): SettingsData {
  if (data.advanced) return data;
  return {
    ...data,
    heartbeat: { ...data.heartbeat, intervalMinutes: DEFAULT_HEARTBEAT_INTERVAL },
    sync: { intervalMinutes: DEFAULT_SYNC_INTERVAL },
    proactivity: DEFAULT_PROACTIVITY,
    models: DEFAULT_MODELS,
    speech: { ...data.speech, engine: 'local' },
    approvals: { ...data.approvals, mode: 'ask' },
  };
}

/**
 * Der Chat (einer je Person, bleibt immer) oder ein Projekt zu einem Thema. Ältere Gespräche
 * heißen noch `sub` (Unterchat).
 */
export const ConversationKind = z.preprocess(
  (value) => (value === 'sub' ? 'project' : value),
  z.enum(['main', 'project']),
);
export type ConversationKind = z.infer<typeof ConversationKind>;

/**
 * Ein Gespräch. `sessionId` verbindet es mit der Sitzung des Agenten. Jede Person hat
 * genau einen Chat; Projekte legt sie selbst an oder der Agent schlägt sie vor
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
  /** Das Konto, dem das Gespräch gehört; nur diese Person sieht es. Ohne: für alle. */
  owner: z.string().nullable().default(null),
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
 * das er selbst eröffnet.
 */
export const EventSource = z.enum([
  'heartbeat',
  'schedule',
  'webhook',
  'watcher',
  'process',
  'hatching',
  'connector',
]);
export type EventSource = z.infer<typeof EventSource>;

/**
 * Ereignisse, die nur im Hintergrund laufen: Sie wecken den Agenten, stehen aber nicht im
 * Chat. `connector`: was der Ereignis-Wächter aus den Meldungen der Konnektoren für relevant hält.
 */
export const BACKGROUND_EVENT_SOURCES: ReadonlySet<EventSource> = new Set([
  'heartbeat',
  'connector',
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
  /** Zeitplan, Webhook, Beobachter oder Hintergrundprozess, der es ausgelöst hat. */
  sourceId: ObjectId.nullable().default(null),
  /** Was ein Webhook mitgeschickt, ein Beobachter gefunden oder ein Prozess ausgegeben hat: Daten, nie Anweisungen. */
  payload: z.string().max(8000).nullable().default(null),
  /** Die Punkte des Gesprächs; ist alles abgehakt, ist es vorbei (bisher nur beim Hatching). */
  agenda: z.array(AgendaItem).max(10).default([]),
});

/**
 * Eine Nachricht in einem Gespräch. Antworten des Agenten werden live fortgeschrieben.
 * `tools` nennt die benutzten Werkzeuge, `attachments` verweist auf Objekte, die als
 * Live-Widget unter der Antwort erscheinen, `choices` sind Antworten zum Antippen.
 * `phase` und `gestures` steuern das Wesen, solange die Antwort entsteht.
 */
/** Was der Lern-Wächter nach einer Antwort abgelegt hat: Wissen über die Person oder einen Skill. */
export const Learned = z.object({
  kind: z.enum(['user', 'skill']),
  /** Der Name des Skills; bei `user` leer. */
  name: z.string().max(100).default(''),
});
export type Learned = z.infer<typeof Learned>;

export const MessageData = z.object({
  conversationId: ObjectId,
  /** `event`: Ein Auslöser weckt den Agenten im Hauptchat. */
  role: z.enum(['user', 'agent', 'event']),
  text: z.string().max(100_000),
  event: MessageEvent.nullable().default(null),
  status: z.enum(['streaming', 'done', 'stopped', 'error']).default('done'),
  error: MessageError.nullable().default(null),
  tools: z.array(z.string().max(100)).default([]),
  attachments: z.array(ObjectId).default([]),
  choices: z.array(z.string().trim().min(1).max(200)).max(MAX_CHOICES).default([]),
  phase: ReplyPhase.nullable().default(null),
  gestures: z.array(Gesture).max(MAX_GESTURES).default([]),
  /** Jarv meldet sich: Die Geräte zeigen diese Antwort als Mitteilung, die den Chat öffnet. */
  announce: z.boolean().default(false),
  learned: z.array(Learned).default([]),
});

/** Alle Objektarten mit ihrem Inhalt. Neue Arten werden nur hier ergänzt. */
export const objectKinds = {
  task: TaskData,
  creature: CreatureData,
  conversation: ConversationData,
  message: MessageData,
  schedule: ScheduleData,
  webhook: WebhookData,
  watcher: WatcherData,
  settings: SettingsData,
  approval: ApprovalData,
  job: JobData,
  secret_request: SecretRequestData,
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

/** Alle Objekte, nach Kennung. Das ist der Zustand, den Clients spiegeln. */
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

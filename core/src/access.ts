import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PASSWORD_MIN_LENGTH,
  Username,
  type AccountInfo,
  type SessionInfo,
  type SessionKind,
} from '@jarvos/schema';
import { Emitter } from './emitter.js';

/** Fehler bei Anmeldung und Passwort, deren Text der Nutzer sehen darf. */
export class AccessError extends Error {}

/** Zu viele Fehlversuche; `retryAfter` in Sekunden. */
export class ThrottledError extends AccessError {
  constructor(readonly retryAfter: number) {
    super(`Zu viele Versuche. Bitte in ${String(retryAfter)} Sekunden noch einmal.`);
  }
}

export interface Device {
  kind: SessionKind;
  name: string;
}

export interface Session extends Device {
  id: string;
}

interface StoredPassword {
  salt: string;
  hash: string;
  N: number;
  r: number;
  p: number;
}

interface StoredAccount {
  username: string;
  password: StoredPassword;
  createdAt: string;
  /** Wann das Onboarding abgeschlossen wurde; fehlt bei älteren Dateien. */
  onboardedAt?: string | null;
}

interface StoredSession extends Device {
  id: string;
  /** SHA-256 des Tokens; das Token selbst wird nie gespeichert. */
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string;
}

interface StoredAccess {
  account: StoredAccount | null;
  sessions: StoredSession[];
  /** Es gab mehrere Konten: Bis zum Werksreset bleibt alles gesperrt. */
  resetRequired?: boolean;
  /** Was das frühere Konto noch an das Gedächtnis abgibt, siehe {@link Access.adopt}. */
  legacy?: LegacyPerson;
}

/** Womit frühere Versionen eine Person beschrieben haben: Kennung und Profil. */
export interface LegacyPerson {
  id: string;
  profile?: {
    firstName?: string;
    lastName?: string;
    birthday?: string | null;
    home?: { label: string } | null;
  };
}

/** Aufbau mit mehreren Konten; ohne Rolle war ein Konto Administrator. */
interface LegacyAccounts {
  accounts: (StoredAccount & LegacyPerson & { role?: 'admin' | 'user' })[];
  sessions: (StoredSession & { accountId?: string })[];
}

/** Aufbau vor den Konten: nur ein Passwort. */
interface LegacyPasswordOnly {
  password: StoredPassword | null;
  sessions: StoredSession[];
}

/** Benutzername des Kontos, in das ein Zugang ohne Konten beim Update übergeht. */
export const LEGACY_USERNAME = 'nutzer';

const SCRYPT = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
/** Sitzungen, die so lange nicht benutzt wurden, verfallen. */
const SESSION_IDLE_MS = 90 * 24 * 60 * 60 * 1000;
/** `lastUsedAt` wird höchstens so oft auf die Platte geschrieben. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
/** Fehlversuche, ab denen jede weitere Anmeldung warten muss. */
const FREE_ATTEMPTS = 5;
const MAX_LOCK_SECONDS = 15 * 60;
function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFC'),
      salt,
      KEY_LENGTH,
      { ...options, maxmem: 256 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

function checkUsername(username: string): string {
  const parsed = Username.safeParse(username);
  if (!parsed.success) throw new AccessError(parsed.error.issues[0]?.message ?? 'Ungültig');
  return parsed.data;
}

function checkPassword(password: string): void {
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new AccessError(
      `Das Passwort braucht mindestens ${String(PASSWORD_MIN_LENGTH)} Zeichen.`,
    );
  }
}

/** Das eine Konto von Jarv-OS mit seinem Passwort und den angemeldeten Geräten. */
export class Access {
  /** Meldet Änderungen am Konto und an den Sitzungen. */
  readonly changes = new Emitter();
  readonly #file: string;
  #data: StoredAccess;
  readonly #failures = new Map<string, { count: number; until: number }>();
  /** Wird verglichen, wenn es den Benutzernamen nicht gibt, damit die Antwort gleich lange dauert. */
  #decoy: Promise<StoredPassword> | undefined;

  constructor(
    dir: string,
    private readonly now: () => number = Date.now,
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.#file = join(dir, 'zugang.json');
    this.#data = this.#load();
  }

  /** Ob es schon ein Konto gibt. Vorher ist nur die Einrichtung möglich. */
  get configured(): boolean {
    return this.#data.account !== null;
  }

  get resetRequired(): boolean {
    return this.#data.resetRequired === true;
  }

  /** Legt beim ersten Start das Konto an und meldet dieses Gerät gleich an. */
  async setup(username: string, password: string, device: Device): Promise<string> {
    if (this.configured) throw new AccessError('Jarv-OS ist schon eingerichtet.');
    await this.#create(username, password);
    return this.#open(device);
  }

  /** Meldet ein Gerät mit Benutzername und Passwort an und gibt sein Token zurück. */
  async login(
    username: string,
    password: string,
    device: Device,
    address: string,
  ): Promise<string> {
    if (!this.configured) throw new AccessError('Jarv-OS ist noch nicht eingerichtet.');
    this.#throttle(address);
    const { account: own } = this.#data;
    const account = own?.username === username.trim().toLowerCase() ? own : null;
    this.#decoy ??= this.#hash(randomBytes(16).toString('hex'));
    const stored = account?.password ?? (await this.#decoy);
    if (!(await this.#matches(password, stored)) || !account) {
      this.#fail(address);
      throw new AccessError('Benutzername oder Passwort stimmt nicht.');
    }
    this.#failures.delete(address);
    return this.#open(device);
  }

  /** Das Konto, wie es die Oberfläche braucht. */
  current(): AccountInfo {
    return {
      onboarded: Boolean(this.#data.account?.onboardedAt),
      resetRequired: this.resetRequired,
    };
  }

  /** Merkt sich, dass das Onboarding abgeschlossen ist. */
  finishOnboarding(): void {
    const { account } = this.#data;
    if (!account) throw new AccessError('Jarv-OS ist noch nicht eingerichtet.');
    account.onboardedAt ??= new Date(this.now()).toISOString();
    this.#save();
    this.changes.emit();
  }

  /** Reicht einmalig weiter, was eine frühere Version je Person abgelegt hat. */
  adopt(take: (person: LegacyPerson) => void): void {
    if (!this.#data.legacy || this.resetRequired) return;
    take(this.#data.legacy);
    delete this.#data.legacy;
    this.#save();
  }

  /** Findet die Sitzung zu einem Token; verfallene werden dabei entfernt. */
  authenticate(token: string | undefined): Session | undefined {
    if (!token || !this.configured) return undefined;
    const tokenHash = sha256(token);
    const session = this.#data.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) return undefined;
    const now = this.now();
    if (now - Date.parse(session.lastUsedAt) > SESSION_IDLE_MS) {
      this.#remove(session.id);
      return undefined;
    }
    if (now - Date.parse(session.lastUsedAt) > TOUCH_INTERVAL_MS) {
      session.lastUsedAt = new Date(now).toISOString();
      this.#save();
    }
    const { id, kind, name } = session;
    return { id, kind, name };
  }

  /** Ob eine Sitzung noch gilt, z. B. für offene Verbindungen nach einer Abmeldung. */
  isActive(id: string): boolean {
    return this.#data.sessions.some((s) => s.id === id);
  }

  /** Die Sitzungen, die zuletzt benutzte zuerst. */
  sessions(currentId: string | null): SessionInfo[] {
    return this.#data.sessions
      .map(({ id, kind, name, createdAt, lastUsedAt }) => ({
        id,
        kind,
        name,
        createdAt,
        lastUsedAt,
        current: id === currentId,
      }))
      .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
  }

  /** Meldet eine Sitzung ab. Offene Verbindungen dieser Sitzung werden getrennt. */
  revoke(id: string): void {
    if (!this.isActive(id)) {
      throw new AccessError('Diese Sitzung gibt es nicht mehr.');
    }
    this.#remove(id);
  }

  /** Ändert das Passwort und meldet die anderen Geräte ab. */
  async changePassword(current: string, next: string, keepId: string): Promise<void> {
    const { account } = this.#data;
    if (!account || !(await this.#matches(current, account.password))) {
      throw new AccessError('Das bisherige Passwort stimmt nicht.');
    }
    checkPassword(next);
    account.password = await this.#hash(next);
    this.#data.sessions = this.#data.sessions.filter((s) => s.id === keepId);
    this.#save();
    this.changes.emit();
  }

  async #create(username: string, password: string): Promise<void> {
    const name = checkUsername(username);
    checkPassword(password);
    const hash = await this.#hash(password);
    // Nach dem asynchronen Hash kann eine andere Einrichtung das Konto bereits angelegt haben.
    if (this.configured) throw new AccessError('Jarv-OS ist schon eingerichtet.');
    this.#data.account = {
      username: name,
      password: hash,
      createdAt: new Date(this.now()).toISOString(),
    };
    this.#save();
    this.changes.emit();
  }

  #open(device: Device): string {
    const token = randomBytes(32).toString('base64url');
    const now = new Date(this.now()).toISOString();
    this.#data.sessions.push({
      id: randomBytes(9).toString('base64url'),
      kind: device.kind,
      name: device.name.slice(0, 80),
      tokenHash: sha256(token),
      createdAt: now,
      lastUsedAt: now,
    });
    this.#save();
    this.changes.emit();
    return token;
  }

  #remove(id: string): void {
    this.#data.sessions = this.#data.sessions.filter((s) => s.id !== id);
    this.#save();
    this.changes.emit();
  }

  /** Nach einigen Fehlversuchen verdoppelt sich die Wartezeit mit jedem weiteren. */
  #throttle(address: string): void {
    const entry = this.#failures.get(address);
    const wait = entry ? Math.ceil((entry.until - this.now()) / 1000) : 0;
    if (wait > 0) throw new ThrottledError(wait);
  }

  #fail(address: string): void {
    const count = (this.#failures.get(address)?.count ?? 0) + 1;
    const lock =
      count < FREE_ATTEMPTS ? 0 : Math.min(2 ** (count - FREE_ATTEMPTS), MAX_LOCK_SECONDS);
    this.#failures.set(address, { count, until: this.now() + lock * 1000 });
    // Nur eine Handvoll Geräte spricht mit dem Core; die Liste bleibt klein.
    if (this.#failures.size > 1000) this.#failures.delete(this.#failures.keys().next().value ?? '');
  }

  async #hash(password: string): Promise<StoredPassword> {
    const salt = randomBytes(16);
    const hash = await derive(password, salt, SCRYPT);
    return { salt: salt.toString('base64'), hash: hash.toString('base64'), ...SCRYPT };
  }

  async #matches(password: string, stored: StoredPassword): Promise<boolean> {
    const expected = Buffer.from(stored.hash, 'base64');
    const actual = await derive(password, Buffer.from(stored.salt, 'base64'), stored);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  #load(): StoredAccess {
    let text: string;
    try {
      text = readFileSync(this.#file, 'utf8');
    } catch (error) {
      // Nur eine fehlende Datei bedeutet „noch nicht eingerichtet“. Eine kaputte Datei
      // darf nie dazu führen, dass jemand anderes ein neues Konto anlegen kann.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return { account: null, sessions: [] };
      throw error;
    }
    const data = JSON.parse(text) as StoredAccess | LegacyAccounts | LegacyPasswordOnly;
    if ('account' in data) return data;
    this.#data = 'accounts' in data ? this.#fromAccounts(data) : this.#fromPassword(data);
    this.#save();
    return this.#data;
  }

  /**
   * Aus mehreren Konten wird eines. Gab es wirklich mehrere, kann sich nur noch der erste
   * Administrator anmelden, um Jarv-OS zurückzusetzen; die Daten der anderen bekommt er nicht.
   */
  #fromAccounts({ accounts, sessions }: LegacyAccounts): StoredAccess {
    const first = accounts.find(({ role = 'admin' }) => role === 'admin') ?? accounts[0];
    if (!first) return { account: null, sessions: [] };
    const { id, username, password, createdAt, onboardedAt = null, profile } = first;
    return {
      account: { username, password, createdAt, onboardedAt },
      sessions: sessions
        .filter(({ accountId }) => accountId === id)
        .map(({ accountId: _, ...session }) => session),
      ...(accounts.length > 1 ? { resetRequired: true } : {}),
      legacy: { id, ...(profile ? { profile } : {}) },
    };
  }

  /** Ein Zugang mit nur einem Passwort wird zum Konto `LEGACY_USERNAME`; Geräte bleiben angemeldet. */
  #fromPassword({ password, sessions }: LegacyPasswordOnly): StoredAccess {
    if (!password) return { account: null, sessions: [] };
    const createdAt = new Date(this.now()).toISOString();
    return { account: { username: LEGACY_USERNAME, password, createdAt }, sessions };
  }

  #save(): void {
    const temp = `${this.#file}.neu`;
    writeFileSync(temp, JSON.stringify(this.#data, null, 2), { mode: 0o600 });
    renameSync(temp, this.#file);
  }
}

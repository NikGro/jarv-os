import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PASSWORD_MIN_LENGTH,
  Profile,
  Username,
  type Person,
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
  /** Das Konto, zu dem die Sitzung gehört. */
  accountId: string;
}

interface StoredPassword {
  salt: string;
  hash: string;
  N: number;
  r: number;
  p: number;
}

interface StoredAccount {
  id: string;
  username: string;
  password: StoredPassword;
  profile: Profile;
  /** Fehlt bei Dateien aus der Zeit, als alle Konten gleichberechtigt waren: dann Administrator. */
  role?: 'admin' | 'user';
  createdAt: string;
  /** Wann die Person ihr Onboarding abgeschlossen hat; fehlt bei älteren Dateien. */
  onboardedAt?: string | null;
}

interface StoredSession extends Device {
  id: string;
  accountId: string;
  /** SHA-256 des Tokens; das Token selbst wird nie gespeichert. */
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string;
}

interface StoredAccess {
  pendingRemoval?: string[];
  accounts: StoredAccount[];
  sessions: StoredSession[];
}

/** Aufbau vor den Konten: ein Passwort für alle, Sitzungen ohne Konto. */
interface LegacyAccess {
  password: StoredPassword | null;
  sessions: Omit<StoredSession, 'accountId'>[];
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

/** Ein Konto, mehrere Gerätesitzungen. Alte Mehrkontendateien bleiben bis zum Reset gesperrt. */
export class Access {
  /** Meldet neue, geänderte und entfernte Konten und Sitzungen. */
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
    return this.#data.accounts.length > 0;
  }

  get resetRequired(): boolean {
    return this.#data.accounts.length > 1;
  }

  /** Legt beim ersten Start das erste Konto an und meldet dieses Gerät gleich an. */
  async setup(username: string, password: string, device: Device): Promise<string> {
    if (this.configured) throw new AccessError('Jarv-OS ist schon eingerichtet.');
    const account = await this.#create(username, password);
    return this.#open(account.id, device);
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
    const account = this.#data.accounts.find((a) => a.username === username.trim().toLowerCase());
    this.#decoy ??= this.#hash(randomBytes(16).toString('hex'));
    const stored = account?.password ?? (await this.#decoy);
    if (!(await this.#matches(password, stored)) || !account) {
      this.#fail(address);
      throw new AccessError('Benutzername oder Passwort stimmt nicht.');
    }
    this.#failures.delete(address);
    return this.#open(account.id, device);
  }

  canReset(id: string): boolean {
    const account = this.#account(id);
    return !!account && (!this.resetRequired || (account.role ?? 'admin') === 'admin');
  }

  // Bereits begonnene Löschungen älterer Installationen müssen vollständig abschließen.
  finishRemovals(clean: (id: string) => void): void {
    for (const id of this.#data.pendingRemoval ?? []) {
      clean(id);
      this.#data.pendingRemoval = this.#data.pendingRemoval?.filter((other) => other !== id) ?? [];
      this.#save();
    }
  }

  /** Alle Konten, das älteste zuerst. */
  people(currentId: string | null = null): Person[] {
    return this.#data.accounts.map((account) => this.#person(account, currentId));
  }

  person(id: string): Person | undefined {
    const account = this.#account(id);
    return account && this.#person(account, null);
  }

  /** Merkt sich, dass die Person das Onboarding abgeschlossen hat. */
  finishOnboarding(id: string): Person {
    const account = this.#account(id);
    if (!account) throw new AccessError('Dieses Konto gibt es nicht mehr.');
    account.onboardedAt ??= new Date(this.now()).toISOString();
    this.#save();
    this.changes.emit();
    return this.#person(account, id);
  }

  updateProfile(id: string, profile: Profile): Person {
    const account = this.#account(id);
    if (!account) throw new AccessError('Dieses Konto gibt es nicht mehr.');
    account.profile = Profile.parse(profile);
    this.#save();
    this.changes.emit();
    return this.#person(account, id);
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
    const { id, kind, name, accountId } = session;
    return { id, kind, name, accountId };
  }

  /** Ob eine Sitzung noch gilt, z. B. für offene Verbindungen nach einer Abmeldung. */
  isActive(id: string): boolean {
    return this.#data.sessions.some((s) => s.id === id);
  }

  /** Die Sitzungen eines Kontos, die zuletzt benutzte zuerst. */
  sessions(accountId: string, currentId: string | null): SessionInfo[] {
    return this.#data.sessions
      .filter((s) => s.accountId === accountId)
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

  /** Meldet eine Sitzung des Kontos ab. Offene Verbindungen dieser Sitzung werden getrennt. */
  revoke(id: string, accountId: string): void {
    if (!this.#data.sessions.some((s) => s.id === id && s.accountId === accountId)) {
      throw new AccessError('Diese Sitzung gibt es nicht mehr.');
    }
    this.#remove(id);
  }

  /** Ändert das Passwort eines Kontos und meldet seine anderen Geräte ab. */
  async changePassword(
    accountId: string,
    current: string,
    next: string,
    keepId: string,
  ): Promise<void> {
    const account = this.#account(accountId);
    if (!account || !(await this.#matches(current, account.password))) {
      throw new AccessError('Das bisherige Passwort stimmt nicht.');
    }
    checkPassword(next);
    account.password = await this.#hash(next);
    this.#data.sessions = this.#data.sessions.filter(
      (s) => s.accountId !== accountId || s.id === keepId,
    );
    this.#save();
    this.changes.emit();
  }

  async #create(username: string, password: string): Promise<StoredAccount> {
    const name = checkUsername(username);
    checkPassword(password);
    const account: StoredAccount = {
      id: randomBytes(9).toString('base64url'),
      username: name,
      password: await this.#hash(password),
      profile: Profile.parse({}),
      createdAt: new Date(this.now()).toISOString(),
    };
    // Nach dem asynchronen Hash kann eine andere Einrichtung das Konto bereits angelegt haben.
    if (this.configured) throw new AccessError('Jarv-OS ist schon eingerichtet.');
    this.#data.accounts.push(account);
    this.#save();
    this.changes.emit();
    return account;
  }

  #account(id: string): StoredAccount | undefined {
    return this.#data.accounts.find((a) => a.id === id);
  }

  #person(account: StoredAccount, currentId: string | null): Person {
    const { id, username, profile, createdAt, onboardedAt } = account;
    return {
      id,
      username,
      profile,
      createdAt,
      onboarded: Boolean(onboardedAt),
      current: id === currentId,
    };
  }

  #open(accountId: string, device: Device): string {
    const token = randomBytes(32).toString('base64url');
    const now = new Date(this.now()).toISOString();
    this.#data.sessions.push({
      id: randomBytes(9).toString('base64url'),
      accountId,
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
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { accounts: [], sessions: [] };
      throw error;
    }
    const data = JSON.parse(text) as StoredAccess | LegacyAccess;
    if ('accounts' in data) {
      // Vorhandene Einladungen verfallen. Nur bei mehreren Konten die alte Reset-Berechtigung lesen.
      Reflect.deleteProperty(data, 'invites');
      if (data.accounts.length === 1 && data.accounts[0]) delete data.accounts[0].role;
      return data;
    }
    return this.#migrate(data);
  }

  /** Ein Zugang mit nur einem Passwort wird zum Konto `LEGACY_USERNAME`; Geräte bleiben angemeldet. */
  #migrate({ password, sessions }: LegacyAccess): StoredAccess {
    if (!password) return { accounts: [], sessions: [] };
    const id = randomBytes(9).toString('base64url');
    this.#data = {
      accounts: [
        {
          id,
          username: LEGACY_USERNAME,
          password,
          profile: Profile.parse({}),
          createdAt: new Date(this.now()).toISOString(),
        },
      ],
      sessions: sessions.map((session) => ({ ...session, accountId: id })),
    };
    this.#save();
    return this.#data;
  }

  #save(): void {
    const temp = `${this.#file}.neu`;
    writeFileSync(temp, JSON.stringify(this.#data, null, 2), { mode: 0o600 });
    renameSync(temp, this.#file);
  }
}

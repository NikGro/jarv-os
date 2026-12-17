import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PASSWORD_MIN_LENGTH, type SessionInfo, type SessionKind } from '@jarvos/schema';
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

interface StoredSession extends Device {
  id: string;
  /** SHA-256 des Tokens; das Token selbst wird nie gespeichert. */
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string;
}

interface StoredAccess {
  password: StoredPassword | null;
  sessions: StoredSession[];
}

const SCRYPT = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
/** Sitzungen, die so lange nicht benutzt wurden, verfallen. */
const SESSION_IDLE_MS = 90 * 24 * 60 * 60 * 1000;
/** `lastUsedAt` wird höchstens so oft auf die Platte geschrieben. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
/** Fehlversuche, ab denen jede weitere Anmeldung warten muss. */
const FREE_ATTEMPTS = 5;
const MAX_LOCK_SECONDS = 15 * 60;
/** So lange gilt ein Kopplungscode. */
const PAIRING_MS = 10 * 60 * 1000;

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

function checkPassword(password: string): void {
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new AccessError(
      `Das Passwort braucht mindestens ${String(PASSWORD_MIN_LENGTH)} Zeichen.`,
    );
  }
}

/**
 * Der Zugang zur Oberfläche und zu den Apps: ein Passwort, das beim ersten Start
 * festgelegt wird, und Sitzungen mit zufälligen Tokens. Gespeichert werden nur der
 * scrypt-Hash des Passworts und SHA-256 der Tokens, nur für den Core lesbar.
 */
export class Access {
  /** Meldet neue, entfernte und verfallene Sitzungen. */
  readonly changes = new Emitter();
  readonly #file: string;
  #data: StoredAccess;
  readonly #failures = new Map<string, { count: number; until: number }>();
  /** Der eine gültige Kopplungscode, nur als Hash und nur im Speicher. */
  #pairing: { hash: string; expiresAt: number } | null = null;

  constructor(
    dir: string,
    private readonly now: () => number = Date.now,
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.#file = join(dir, 'zugang.json');
    this.#data = this.#load();
  }

  /** Ob schon ein Passwort festgelegt wurde. Vorher ist nur die Einrichtung möglich. */
  get configured(): boolean {
    return this.#data.password !== null;
  }

  /** Legt beim ersten Start das Passwort fest und meldet dieses Gerät gleich an. */
  async setup(password: string, device: Device): Promise<string> {
    if (this.configured) throw new AccessError('Das Passwort ist schon festgelegt.');
    checkPassword(password);
    this.#data.password = await this.#hash(password);
    return this.#open(device);
  }

  /** Meldet ein Gerät mit dem Passwort an und gibt sein Token zurück. */
  async login(password: string, device: Device, address: string): Promise<string> {
    const stored = this.#data.password;
    if (!stored) throw new AccessError('Es ist noch kein Passwort festgelegt.');
    this.#throttle(address);
    if (!(await this.#matches(password, stored))) {
      this.#fail(address);
      throw new AccessError('Das Passwort stimmt nicht.');
    }
    this.#failures.delete(address);
    return this.#open(device);
  }

  /**
   * Erzeugt einen Einmal-Code für den QR-Code, mit dem sich eine App ohne Passwort
   * anmeldet. Ein neuer Code ersetzt den alten.
   */
  createPairingCode(): { code: string; expiresAt: string } {
    const code = randomBytes(24).toString('base64url');
    const expiresAt = this.now() + PAIRING_MS;
    this.#pairing = { hash: sha256(code), expiresAt };
    return { code, expiresAt: new Date(expiresAt).toISOString() };
  }

  /** Tauscht den Kopplungscode gegen das Token einer App; der Code gilt danach nicht mehr. */
  pair(code: string, name: string, address: string): string {
    this.#throttle(address);
    const pairing = this.#pairing;
    const actual = Buffer.from(sha256(code));
    if (
      !pairing ||
      pairing.expiresAt < this.now() ||
      !timingSafeEqual(actual, Buffer.from(pairing.hash))
    ) {
      this.#fail(address);
      throw new AccessError('Der Kopplungscode ist ungültig oder abgelaufen.');
    }
    this.#pairing = null;
    this.#failures.delete(address);
    return this.#open({ kind: 'app', name });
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
    return { id: session.id, kind: session.kind, name: session.name };
  }

  /** Ob eine Sitzung noch gilt, z. B. für offene Verbindungen nach einer Abmeldung. */
  isActive(id: string): boolean {
    return this.#data.sessions.some((s) => s.id === id);
  }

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
    if (!this.isActive(id)) throw new AccessError('Diese Sitzung gibt es nicht mehr.');
    this.#remove(id);
  }

  /** Ändert das Passwort und meldet alle anderen Geräte ab. */
  async changePassword(current: string, next: string, keepId: string): Promise<void> {
    const stored = this.#data.password;
    if (!stored || !(await this.#matches(current, stored))) {
      throw new AccessError('Das bisherige Passwort stimmt nicht.');
    }
    checkPassword(next);
    this.#data.password = await this.#hash(next);
    this.#data.sessions = this.#data.sessions.filter((s) => s.id === keepId);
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
      // darf nie dazu führen, dass jemand anderes ein neues Passwort festlegen kann.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return { password: null, sessions: [] };
      throw error;
    }
    return JSON.parse(text) as StoredAccess;
  }

  #save(): void {
    const temp = `${this.#file}.neu`;
    writeFileSync(temp, JSON.stringify(this.#data, null, 2), { mode: 0o600 });
    renameSync(temp, this.#file);
  }
}

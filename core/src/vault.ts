import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SECRET_REQUEST_TIMEOUT_MS,
  VaultInput,
  type JarvObject,
  type SecretRequestState,
  type VaultEntry,
} from '@jarvos/schema';
import { Emitter } from './emitter.js';
import type { Store } from './store.js';

/** Fehler im Tresor, deren Text der Nutzer sehen darf. */
export class VaultError extends Error {}

/** So viele Nutzungen merkt sich ein Eintrag. */
const USE_LIMIT = 20;

/** Ein Passwort, verschlüsselt mit AES-256-GCM. */
interface Sealed {
  iv: string;
  tag: string;
  data: string;
}

interface StoredEntry extends VaultEntry {
  /** Das Konto, dem der Eintrag gehört. */
  owner: string;
  secret: Sealed;
}

type Settled = Exclude<SecretRequestState, 'pending'>;

export interface SecretRequest {
  owner: string;
  conversationId: string;
  name: string;
  username: string;
  reason: string;
  /** Hängt das Eingabefeld an die laufende Antwort. */
  attach: (id: string) => void;
  signal?: AbortSignal | undefined;
}

export interface VaultOptions {
  /** Der Ordner für geheime Dateien; dort liegen Tresor und Schlüssel. */
  dir: string;
  store: Store;
  now?: () => Date;
}

/**
 * Der Passwort-Tresor. Jede Person hat ihre eigenen Einträge; die Passwörter liegen
 * verschlüsselt auf der Platte, der Schlüssel in einer eigenen Datei daneben. Der Agent
 * sieht nur Namen und Benutzernamen und gibt Passwörter als Umgebungsvariablen an Befehle.
 */
export class Vault {
  /** Meldet Änderungen, damit offene Tresor-Ansichten neu laden. */
  readonly changes = new Emitter();
  readonly #file: string;
  readonly #key: Buffer;
  readonly #store: Store;
  readonly #now: () => Date;
  readonly #entries: StoredEntry[];
  readonly #waiting = new Map<string, (state: Settled) => void>();

  constructor({ dir, store, now = () => new Date() }: VaultOptions) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.#file = join(dir, 'tresor.json');
    this.#key = loadKey(join(dir, 'tresor-schluessel'));
    this.#store = store;
    this.#now = now;
    this.#entries = this.#load();
    // Was vor einem Neustart offen war, hat keinen wartenden Agenten mehr.
    for (const request of this.#requests()) {
      if (request.data.state === 'pending') this.#settle(request.id, 'expired');
    }
  }

  /** Die Einträge einer Person, nach Namen sortiert, ohne Passwörter. */
  list(owner: string): VaultEntry[] {
    return this.#entries
      .filter((entry) => entry.owner === owner)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(publicEntry);
  }

  /** Legt einen Eintrag an oder ändert ihn. Ein Name kommt je Person nur einmal vor. */
  save(owner: string, input: VaultInput): VaultEntry {
    const { id, name, username, note, secret } = VaultInput.parse(input);
    const existing = id ? this.#own(owner, id) : this.#byName(owner, name);
    const clash = this.#byName(owner, name);
    if (clash && clash !== existing) throw new VaultError(`„${name}“ gibt es im Tresor schon.`);
    const at = this.#now().toISOString();
    if (existing) {
      Object.assign(existing, { name, username, note, updatedAt: at });
      if (secret) existing.secret = this.#seal(secret);
      this.#save();
      return publicEntry(existing);
    }
    if (!secret) throw new VaultError('Ein neuer Eintrag braucht ein Passwort.');
    const entry: StoredEntry = {
      id: randomUUID(),
      owner,
      name,
      username,
      note,
      createdAt: at,
      updatedAt: at,
      uses: [],
      secret: this.#seal(secret),
    };
    this.#entries.push(entry);
    this.#save();
    return publicEntry(entry);
  }

  remove(owner: string, id: string): void {
    const index = this.#entries.indexOf(this.#own(owner, id));
    this.#entries.splice(index, 1);
    this.#save();
  }

  /** Das Passwort eines Eintrags für die Person selbst, etwa zum Nachschauen. */
  reveal(owner: string, id: string): string {
    return this.#open(this.#own(owner, id).secret);
  }

  /** Das Passwort für den Agenten; die Nutzung wird mit ihrem Zweck vermerkt. */
  use(owner: string, name: string, purpose: string): string {
    const entry = this.#byName(owner, name);
    if (!entry) throw new VaultError(`„${name}“ steht nicht im Tresor.`);
    entry.uses = [{ at: this.#now().toISOString(), purpose }, ...entry.uses].slice(0, USE_LIMIT);
    this.#save();
    return this.#open(entry.secret);
  }

  /**
   * Bittet die Person im Chat um ein Passwort und wartet auf ihre Antwort. Der Wert geht
   * über `answer` direkt in den Tresor, nie in den Verlauf.
   */
  async request({
    owner,
    conversationId,
    name,
    username,
    reason,
    attach,
    signal,
  }: SecretRequest): Promise<Settled> {
    const id = this.#store.dispatch(
      {
        type: 'object.create',
        kind: 'secret_request',
        data: { conversationId, owner, name, username, reason },
      },
      'agent',
    ).id;
    attach(id);
    return this.#wait(id, signal);
  }

  /** Die Antwort auf eine Bitte: ein Passwort, oder `null` zum Ablehnen. */
  answer(owner: string, id: string, secret: string | null, username?: string): void {
    const request = this.#store.get(id) as JarvObject<'secret_request'> | undefined;
    if (request?.kind !== 'secret_request' || request.data.owner !== owner) {
      throw new VaultError('Diese Bitte gibt es nicht mehr.');
    }
    if (request.data.state !== 'pending') return;
    if (secret === null) {
      this.#settle(id, 'declined');
      return;
    }
    const existing = this.#byName(owner, request.data.name);
    this.save(owner, {
      ...(existing ? { id: existing.id, note: existing.note } : {}),
      name: request.data.name,
      username: username ?? request.data.username,
      secret,
    });
    this.#settle(id, 'saved');
  }

  /**
   * Ersetzt ein Passwort, das jemand selbst in den Chat geschrieben hat, in den Nachrichten
   * des Gesprächs durch einen Verweis auf den Eintrag.
   */
  scrub(conversationId: string, secret: string, name: string): void {
    for (const message of Object.values(this.#store.objects)) {
      if (message.kind !== 'message') continue;
      const { data } = message as JarvObject<'message'>;
      if (data.conversationId !== conversationId || !data.text.includes(secret)) continue;
      this.#store.dispatch(
        {
          type: 'object.update',
          id: message.id,
          changes: { text: data.text.split(secret).join(`🔐 ${name}`) },
        },
        'system',
      );
    }
  }

  /** Lässt alle Wartenden los, etwa beim Herunterfahren. */
  close(): void {
    for (const id of [...this.#waiting.keys()]) this.#settle(id, 'expired');
  }

  #wait(id: string, signal: AbortSignal | undefined): Promise<Settled> {
    return new Promise((resolve) => {
      const expire = () => {
        this.#settle(id, 'expired');
      };
      const timer = setTimeout(expire, SECRET_REQUEST_TIMEOUT_MS);
      signal?.addEventListener('abort', expire);
      this.#waiting.set(id, (state) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', expire);
        this.#waiting.delete(id);
        resolve(state);
      });
    });
  }

  #settle(id: string, state: Settled): void {
    if (this.#store.get(id)) {
      this.#store.dispatch({ type: 'object.update', id, changes: { state } }, 'system');
    }
    this.#waiting.get(id)?.(state);
  }

  #requests(): JarvObject<'secret_request'>[] {
    return Object.values(this.#store.objects).filter(
      (o): o is JarvObject<'secret_request'> => o.kind === 'secret_request',
    );
  }

  #own(owner: string, id: string): StoredEntry {
    const entry = this.#entries.find((e) => e.id === id && e.owner === owner);
    if (!entry) throw new VaultError('Diesen Eintrag gibt es nicht mehr.');
    return entry;
  }

  #byName(owner: string, name: string): StoredEntry | undefined {
    const wanted = name.trim().toLocaleLowerCase();
    return this.#entries.find((e) => e.owner === owner && e.name.toLocaleLowerCase() === wanted);
  }

  #seal(secret: string): Sealed {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.#key, iv);
    const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    };
  }

  #open({ iv, tag, data }: Sealed): string {
    const decipher = createDecipheriv('aes-256-gcm', this.#key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
      'utf8',
    );
  }

  #load(): StoredEntry[] {
    try {
      return (JSON.parse(readFileSync(this.#file, 'utf8')) as { entries: StoredEntry[] }).entries;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  #save(): void {
    const temp = `${this.#file}.neu`;
    writeFileSync(temp, JSON.stringify({ entries: this.#entries }, null, 2), { mode: 0o600 });
    renameSync(temp, this.#file);
    this.changes.emit();
  }
}

function publicEntry({ id, name, username, note, createdAt, updatedAt, uses }: StoredEntry) {
  return { id, name, username, note, createdAt, updatedAt, uses: [...uses] };
}

/** Liest den Tresor-Schlüssel oder legt ihn beim ersten Start an. */
function loadKey(file: string): Buffer {
  try {
    return Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const key = randomBytes(32);
  writeFileSync(file, key.toString('base64'), { mode: 0o600 });
  return key;
}

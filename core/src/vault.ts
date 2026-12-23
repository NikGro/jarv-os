import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  VAULT_FIELD_LIMIT,
  VaultInput,
  type JarvObject,
  type SecretRequestState,
  type VaultEntry,
  type VaultFieldRequest,
} from '@jarvos/schema';
import { Emitter } from './emitter.js';
import { wakeAgent } from './events.js';
import { readJson, Sealer, writeJson, type Sealed } from './sealed.js';
import type { Store } from './store.js';

/** Fehler im Tresor, deren Text der Nutzer sehen darf. */
export class VaultError extends Error {}

/** So viele Nutzungen merkt sich ein Eintrag. */
const USE_LIMIT = 20;

/** Ein Feld auf der Platte: Geheimnisse verschlüsselt, alles andere lesbar. */
interface StoredField {
  label: string;
  value: string | Sealed;
}

interface StoredEntry extends Omit<VaultEntry, 'fields'> {
  fields: StoredField[];
}

/** So sahen Einträge aus, als jeder genau einen Benutzernamen und ein Passwort hatte. */
interface LegacyEntry extends Omit<StoredEntry, 'fields'> {
  username: string;
  secret: Sealed;
}

type Settled = Exclude<SecretRequestState, 'pending'>;

export interface SecretRequest {
  conversationId: string;
  name: string;
  fields: VaultFieldRequest[];
  reason: string;
  /** Hängt das Formular an die laufende Antwort. */
  attach: (id: string) => void;
}

export interface VaultOptions {
  /** Der Ordner für geheime Dateien; dort liegen Tresor und Schlüssel. */
  dir: string;
  store: Store;
  now?: () => Date;
}

/**
 * Der Passwort-Tresor. Ein Eintrag hat so viele Felder, wie der Dienst verlangt. Geheime Felder liegen verschlüsselt auf der Platte, der Schlüssel in einer
 * eigenen Datei daneben. Der Agent sieht Beschriftungen und offene Felder und gibt
 * Geheimnisse als Umgebungsvariablen an Befehle.
 */
export class Vault {
  /** Meldet Änderungen, damit offene Tresor-Ansichten neu laden. */
  readonly changes = new Emitter();
  readonly #file: string;
  readonly #sealer: Sealer;
  readonly #store: Store;
  readonly #now: () => Date;
  readonly #entries: StoredEntry[];

  constructor({ dir, store, now = () => new Date() }: VaultOptions) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.#file = join(dir, 'tresor.json');
    this.#sealer = new Sealer(dir);
    this.#store = store;
    this.#now = now;
    this.#entries = this.#load();
  }

  /** Die Einträge, nach Namen sortiert, ohne Geheimnisse. */
  list(): VaultEntry[] {
    return this.#entries.toSorted((a, b) => a.name.localeCompare(b.name)).map(publicEntry);
  }

  /** Legt einen Eintrag an oder ändert ihn. Ein Name kommt nur einmal vor. */
  save(input: VaultInput): VaultEntry {
    const { id, name, note, fields } = VaultInput.parse(input);
    if (new Set(fields.map(({ label }) => label)).size < fields.length) {
      throw new VaultError('Jede Beschriftung kommt nur einmal vor.');
    }
    const existing = id ? this.#own(id) : this.#byName(name);
    const clash = this.#byName(name);
    if (clash && clash !== existing) throw new VaultError(`„${name}“ gibt es im Tresor schon.`);
    const stored = fields.map(({ label, secret, value }): StoredField => {
      if (!secret) return { label, value: value.trim() };
      if (value) return { label, value: this.#sealer.seal(value) };
      const kept = existing?.fields.find((f) => f.label === label && isSecret(f));
      if (!kept) throw new VaultError(`„${label}“ fehlt noch.`);
      return kept;
    });
    const at = this.#now().toISOString();
    if (existing) {
      Object.assign(existing, { name, note, fields: stored, updatedAt: at });
      this.#save();
      return publicEntry(existing);
    }
    const entry: StoredEntry = {
      id: randomUUID(),
      name,
      note,
      fields: stored,
      createdAt: at,
      updatedAt: at,
      uses: [],
    };
    this.#entries.push(entry);
    this.#save();
    return publicEntry(entry);
  }

  remove(id: string): void {
    const index = this.#entries.indexOf(this.#own(id));
    this.#entries.splice(index, 1);
    this.#save();
  }

  /** Ein geheimes Feld für die Person selbst, etwa zum Nachschauen. */
  reveal(id: string, label: string): string {
    return this.#value(this.#own(id), label);
  }

  /**
   * Ein Wert für den Agenten; die Nutzung wird mit ihrem Zweck vermerkt. `reference` ist der
   * Name des Eintrags (dann gilt sein erstes Geheimnis) oder „Name/Beschriftung“.
   */
  use(reference: string, purpose: string): string {
    const slash = reference.lastIndexOf('/');
    const whole = this.#byName(reference);
    const entry = whole ?? (slash > 0 ? this.#byName(reference.slice(0, slash)) : undefined);
    if (!entry) throw new VaultError(`„${reference}“ steht nicht im Tresor.`);
    const value = this.#value(entry, whole ? undefined : reference.slice(slash + 1).trim());
    entry.uses = [{ at: this.#now().toISOString(), purpose }, ...entry.uses].slice(0, USE_LIMIT);
    this.#save();
    return value;
  }

  #value(entry: StoredEntry, label?: string): string {
    const field = entry.fields.find((f) =>
      label === undefined ? isSecret(f) : f.label.toLocaleLowerCase() === label.toLocaleLowerCase(),
    );
    if (!field) throw new VaultError(`„${entry.name}“ hat dieses Feld nicht.`);
    return typeof field.value === 'string' ? field.value : this.#sealer.open(field.value);
  }

  /**
   * Bittet die Person im Chat um Zugangsdaten. Niemand wartet darauf: Das Formular bleibt offen,
   * bis sie es ausfüllt oder ablehnt, und ihre Antwort weckt den Agenten. Die Werte gehen über
   * `answer` direkt in den Tresor, nie in den Verlauf.
   */
  request({ conversationId, name, fields, reason, attach }: SecretRequest): void {
    for (const { id, data } of this.#store.byKind('secret_request')) {
      const same = data.conversationId === conversationId && data.name === name;
      if (same && data.state === 'pending') this.#settle(id, 'expired');
    }
    attach(
      this.#store.dispatch(
        {
          type: 'object.create',
          kind: 'secret_request',
          data: { conversationId, name, fields, reason },
        },
        'agent',
      ).id,
    );
  }

  /** Die Antwort auf eine Bitte: die Werte der Felder in ihrer Reihenfolge, `null` lehnt ab. */
  answer(id: string, values: string[] | null): void {
    const request = this.#store.get(id) as JarvObject<'secret_request'> | undefined;
    if (request?.kind !== 'secret_request') {
      throw new VaultError('Diese Bitte gibt es nicht mehr.');
    }
    if (request.data.state !== 'pending') return;
    if (values === null) {
      this.#settle(id, 'declined');
      this.#wake(request, 'The user declined the vault form. Do not ask again for now.');
      return;
    }
    const { name, fields } = request.data;
    const existing = this.#byName(name);
    // Was der Eintrag schon hat und worum niemand bat, bleibt erhalten.
    const others = existing
      ? publicEntry(existing).fields.filter((f) => !fields.some(({ label }) => label === f.label))
      : [];
    this.save({
      ...(existing ? { id: existing.id, note: existing.note } : {}),
      name,
      fields: [
        ...fields.map(({ label, secret }, index) => ({
          label,
          secret,
          value: values[index] ?? '',
        })),
        ...others,
      ].slice(0, VAULT_FIELD_LIMIT),
    });
    this.#settle(id, 'saved');
    this.#wake(request, `The user filled in the vault form: saved as "${name}". Continue with it.`);
  }

  /**
   * Ersetzt ein Passwort, das jemand selbst in den Chat geschrieben hat, in den Nachrichten
   * des Gesprächs durch einen Verweis auf den Eintrag.
   */
  scrub(conversationId: string, secret: string, name: string): void {
    for (const message of this.#store.messages(conversationId)) {
      const { data } = message;
      if (!data.text.includes(secret)) continue;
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

  #settle(id: string, state: Settled): void {
    this.#store.dispatch({ type: 'object.update', id, changes: { state } }, 'system');
  }

  #wake({ id, data }: JarvObject<'secret_request'>, text: string): void {
    wakeAgent(this.#store, data.conversationId, text, {
      source: 'vault',
      title: data.name,
      sourceId: id,
    });
  }

  #own(id: string): StoredEntry {
    const entry = this.#entries.find((e) => e.id === id);
    if (!entry) throw new VaultError('Diesen Eintrag gibt es nicht mehr.');
    return entry;
  }

  #byName(name: string): StoredEntry | undefined {
    const wanted = name.trim().toLocaleLowerCase();
    return this.#entries.find((e) => e.name.toLocaleLowerCase() === wanted);
  }

  #load(): StoredEntry[] {
    const { entries } = readJson<{ entries: (StoredEntry | LegacyEntry)[] }>(this.#file, {
      entries: [],
    });
    return entries.map((entry) => {
      if ('fields' in entry) return entry;
      const { username, secret, ...rest } = entry;
      const login = username ? [{ label: 'username', value: username }] : [];
      return { ...rest, fields: [...login, { label: 'password', value: secret }] };
    });
  }

  #save(): void {
    writeJson(this.#file, { entries: this.#entries });
    this.changes.emit();
  }
}

const isSecret = (field: StoredField): boolean => typeof field.value !== 'string';

function publicEntry({ id, name, note, fields, createdAt, updatedAt, uses }: StoredEntry) {
  return {
    id,
    name,
    note,
    fields: fields.map(({ label, value }) =>
      typeof value === 'string'
        ? { label, secret: false, value }
        : { label, secret: true, value: '' },
    ),
    createdAt,
    updatedAt,
    uses: [...uses],
  };
}

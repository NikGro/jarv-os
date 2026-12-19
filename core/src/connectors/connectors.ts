import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  CONNECTOR_POLL_MINUTES,
  CONNECTOR_SERVICES,
  type ConnectorProvider,
  type ConnectorService,
  type JarvObject,
} from '@jarvos/schema';
import { readJson, Sealer, writeJson, type Sealed } from '../sealed.js';
import type { Store } from '../store.js';
import { googleClient } from './google.js';
import { ConnectorError } from './http.js';
import { icloudClient } from './icloud.js';
import { microsoftClient } from './microsoft.js';
import {
  googleAuthUrl,
  googleExchange,
  microsoftDeviceCode,
  pkce,
  refresh,
  type OAuthConfig,
} from './oauth.js';
import type { Credentials, ProviderClient } from './types.js';

export type Connector = JarvObject<'connector'>;

/** So lange gilt eine begonnene Anmeldung bei Google. */
const PENDING_MS = 10 * 60_000;
/** Der Weg, auf den Google nach der Anmeldung zurückleitet. */
export const GOOGLE_CALLBACK_PATH = '/connect/google/callback';

interface Stored {
  pending?: Sealed;
  owner: string;
  credentials: Sealed;
  /** Je Dienst, bis wohin der Core zuletzt abgeholt hat. */
  cursors: Partial<Record<ConnectorService, string>>;
}

interface PendingGoogle {
  owner: string;
  verifier: string;
  redirectUri: string;
  expiresAt: number;
}

export interface ConnectorsOptions {
  store: Store;
  /** Der Ordner für geheime Dateien. */
  dir: string;
  oauth: OAuthConfig;
  timeZone: () => string;
  /** Meldet, was bei einem Konto neu ist, etwa an den Ereignis-Wächter. */
  onNews: (connector: Connector, lines: string[], batchId: string) => void;
  now?: () => Date;
}

/**
 * Die Verbindungen zu Konten bei Google, Microsoft und iCloud. Jede ist ein Objekt der
 * Person, die sie einrichtet; Zugangsdaten und der Stand des Abholens liegen verschlüsselt
 * beim Core. Alle fünf Minuten holt er ab, was neu ist (Mails, Termine), und meldet es.
 */
export class Connectors {
  readonly #options: ConnectorsOptions;
  readonly #now: () => Date;
  readonly #file: string;
  readonly #sealer: Sealer;
  readonly #state: Map<string, Stored>;
  readonly #pending = new Map<string, PendingGoogle>();
  readonly #removed = new Set<string>();
  readonly #clients = new Map<string, ProviderClient>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #polling = false;

  constructor(options: ConnectorsOptions) {
    this.#options = options;
    this.#now = options.now ?? (() => new Date());
    mkdirSync(options.dir, { recursive: true, mode: 0o700 });
    this.#file = join(options.dir, 'konnektoren.json');
    this.#sealer = new Sealer(options.dir);
    // Was nicht mehr als Objekt da ist, braucht auch keine Zugangsdaten mehr.
    this.#state = new Map(
      Object.entries(readJson<Record<string, Stored>>(this.#file, {})).filter(([id]) =>
        options.store.get(id),
      ),
    );
    this.#save();
  }

  /** Welche Anbieter sich einrichten lassen; Google und Microsoft brauchen eine App-Registrierung. */
  available(): Record<ConnectorProvider, boolean> {
    const { oauth } = this.#options;
    return { google: Boolean(oauth.google), microsoft: Boolean(oauth.microsoft), icloud: true };
  }

  /** Beginnt die Anmeldung bei Google; `origin` ist die Adresse, unter der die Person Jarv-OS öffnet. */
  startGoogle(owner: string, origin: string): string {
    const config = this.#options.oauth.google;
    if (!config) throw new ConnectorError('Für Google fehlt die App-Registrierung.');
    const state = randomBytes(24).toString('base64url');
    const { verifier, challenge } = pkce();
    const redirectUri = new URL(GOOGLE_CALLBACK_PATH, origin).toString();
    this.#pending.set(state, {
      owner,
      verifier,
      redirectUri,
      expiresAt: this.#now().getTime() + PENDING_MS,
    });
    return googleAuthUrl(config.clientId, redirectUri, state, challenge);
  }

  /** Schließt die Anmeldung bei Google ab, wenn Google mit dem Code zurückleitet. */
  async finishGoogle(state: string, code: string): Promise<Connector> {
    const pending = this.#pending.get(state);
    this.#pending.delete(state);
    const config = this.#options.oauth.google;
    if (!pending || !config || pending.expiresAt < this.#now().getTime()) {
      throw new ConnectorError('Diese Anmeldung ist abgelaufen. Bitte noch einmal verbinden.');
    }
    const { account, credentials } = await googleExchange(
      config,
      code,
      pending.redirectUri,
      pending.verifier,
      this.#now().getTime(),
    );
    return this.#add(pending.owner, 'google', account || 'Google', credentials);
  }

  /**
   * Beginnt die Anmeldung bei Microsoft mit Gerätecode. Die Verbindung entsteht im
   * Hintergrund, sobald die Person bei Microsoft bestätigt hat.
   */
  async startMicrosoft(owner: string): Promise<{ userCode: string; verificationUri: string }> {
    const config = this.#options.oauth.microsoft;
    if (!config) throw new ConnectorError('Für Microsoft fehlt die App-Registrierung.');
    const { userCode, verificationUri, done } = await microsoftDeviceCode(config, () =>
      this.#now().getTime(),
    );
    void done
      .then(({ account, credentials }) =>
        this.#add(owner, 'microsoft', account || 'Microsoft', credentials),
      )
      .catch((error: unknown) => {
        console.error('Anmeldung bei Microsoft fehlgeschlagen', error);
      });
    return { userCode, verificationUri };
  }

  /** Verbindet iCloud mit Apple-ID und app-spezifischem Passwort; prüft die Anmeldung gleich. */
  async connectICloud(owner: string, username: string, password: string): Promise<Connector> {
    const client = icloudClient(username, password, this.#options.timeZone, this.#now);
    try {
      await client.verify();
    } catch (error) {
      if (error instanceof ConnectorError && error.status === 401) {
        throw new ConnectorError('iCloud hat die Anmeldung abgelehnt. Stimmt das App-Passwort?');
      }
      throw error;
    }
    return this.#add(owner, 'icloud', username, { kind: 'password', username, password });
  }

  forget(owner: string) {
    this.#removed.add(owner);
    for (const [key, auth] of this.#pending) if (auth.owner === owner) this.#pending.delete(key);
    for (const [id, value] of this.#state)
      if (value.owner === owner) {
        this.#state.delete(id);
        this.#clients.delete(id);
      }
    this.#save();
  }

  remove(owner: string, id: string): void {
    const connector = this.#store.get(id) as Connector | undefined;
    if (connector?.kind !== 'connector' || connector.data.owner !== owner) {
      throw new ConnectorError('Diese Verbindung gibt es nicht.');
    }
    this.#store.dispatch({ type: 'object.delete', id }, 'system');
    this.#state.delete(id);
    this.#clients.delete(id);
    this.#save();
  }

  /** Die Konten einer Person, die einen Dienst anbieten, mit ihrem Zugang dazu. */
  services<S extends ConnectorService>(
    owner: string,
    service: S,
  ): { connector: Connector; client: NonNullable<ProviderClient[S]> }[] {
    return this.#connectors()
      .filter((c) => c.data.owner === owner && c.data.services.includes(service))
      .flatMap((connector) => {
        const client = this.#client(connector)[service];
        return client ? [{ connector, client }] : [];
      });
  }

  start(): void {
    void this.poll();
    this.#timer = setInterval(() => void this.poll(), CONNECTOR_POLL_MINUTES * 60_000);
  }

  close(): void {
    clearInterval(this.#timer);
  }

  /** Holt bei allen Konten ab, was neu ist. */
  async poll(): Promise<void> {
    if (this.#polling) return;
    this.#polling = true;
    try {
      for (const connector of this.#connectors()) await this.#poll(connector);
    } finally {
      this.#polling = false;
    }
  }

  async #poll(connector: Connector): Promise<void> {
    const stored = this.#state.get(connector.id);
    if (!stored) return;
    const client = this.#client(connector);
    const deliver = () => {
      const { pending } = stored;
      if (!pending || this.#state.get(connector.id) !== stored) return;
      const lines = JSON.parse(this.#sealer.open(pending)) as string[];
      this.#options.onNews(connector, lines, pending.iv);
      delete stored.pending;
      try {
        this.#save();
      } catch (error) {
        stored.pending = pending;
        throw error;
      }
    };
    const cursors = { ...stored.cursors };
    const lines: string[] = [];
    try {
      deliver();
      for (const service of ['mail', 'calendar', 'tasks'] as const) {
        const source = client[service];
        if (!source || !connector.data.services.includes(service)) continue;
        const news = await source.news(stored.cursors[service] ?? null);
        cursors[service] = news.cursor;
        lines.push(...news.lines);
      }
      if (this.#state.get(connector.id) !== stored) return;
      const previous = stored.cursors;
      stored.cursors = cursors;
      try {
        if (lines.length) stored.pending = this.#sealer.seal(JSON.stringify(lines));
        this.#save();
      } catch (error) {
        stored.cursors = previous;
        delete stored.pending;
        throw error;
      }
      deliver();
      this.#update(connector.id, { state: 'connected', error: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.#update(connector.id, { state: 'failed', error: message.slice(0, 500) });
    }
  }

  get #store(): Store {
    return this.#options.store;
  }

  #connectors(): Connector[] {
    return this.#store.byKind('connector');
  }

  #add(
    owner: string,
    provider: ConnectorProvider,
    account: string,
    credentials: Credentials,
  ): Connector {
    if (this.#removed.has(owner)) throw new ConnectorError('Konto wurde entfernt.');
    // Dasselbe Konto ein zweites Mal ersetzt die alte Verbindung.
    const existing = this.#connectors().find(
      (c) => c.data.owner === owner && c.data.provider === provider && c.data.account === account,
    );
    if (existing) this.remove(owner, existing.id);
    const { id } = this.#store.dispatch(
      {
        type: 'object.create',
        kind: 'connector',
        data: { owner, provider, account, services: [...CONNECTOR_SERVICES[provider]] },
      },
      'system',
    );
    this.#state.set(id, {
      owner,
      credentials: this.#sealer.seal(JSON.stringify(credentials)),
      cursors: {},
    });
    this.#save();
    const connector = this.#store.get(id) as Connector;
    // Der erste Durchgang merkt sich nur den Stand, damit danach nur Neues gemeldet wird.
    void this.#poll(connector);
    return connector;
  }

  #credentials(id: string): Credentials {
    const stored = this.#state.get(id);
    if (!stored) throw new ConnectorError('Die Zugangsdaten dieser Verbindung fehlen.');
    return JSON.parse(this.#sealer.open(stored.credentials)) as Credentials;
  }

  /** Ein gültiger Zugang für OAuth-Konten; abgelaufene erneuert er und merkt sie sich. */
  #token(connector: Connector): () => Promise<string> {
    return async () => {
      const credentials = this.#credentials(connector.id);
      if (credentials.kind !== 'oauth') throw new ConnectorError('Kein OAuth-Konto.');
      if (credentials.expiresAt > this.#now().getTime()) return credentials.accessToken;
      const provider = connector.data.provider === 'google' ? 'google' : 'microsoft';
      const fresh = await refresh(
        provider,
        this.#options.oauth,
        credentials.refreshToken,
        this.#now().getTime(),
      );
      const stored = this.#state.get(connector.id);
      if (stored) stored.credentials = this.#sealer.seal(JSON.stringify(fresh));
      this.#save();
      return fresh.kind === 'oauth' ? fresh.accessToken : '';
    };
  }

  #client(connector: Connector): ProviderClient {
    const cached = this.#clients.get(connector.id);
    if (cached) return cached;
    let client: ProviderClient;
    switch (connector.data.provider) {
      case 'google':
        client = googleClient(this.#token(connector), this.#now);
        break;
      case 'microsoft':
        client = microsoftClient(this.#token(connector), this.#now);
        break;
      case 'icloud': {
        const credentials = this.#credentials(connector.id);
        if (credentials.kind !== 'password') throw new ConnectorError('Kein Passwort-Konto.');
        client = icloudClient(
          credentials.username,
          credentials.password,
          this.#options.timeZone,
          this.#now,
        );
        break;
      }
    }
    this.#clients.set(connector.id, client);
    return client;
  }

  #update(id: string, changes: Partial<Connector['data']>): void {
    if (!this.#store.get(id)) return;
    this.#store.dispatch(
      { type: 'object.update', id, changes: { ...changes, lastSyncAt: this.#now().toISOString() } },
      'system',
    );
  }

  #save(): void {
    writeJson(this.#file, Object.fromEntries(this.#state));
  }
}

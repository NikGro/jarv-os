import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { z } from 'zod';
import {
  MOVE_FILE_LIMIT,
  MOVE_TOTAL_LIMIT,
  type MoveChange,
  type MoveFact,
  type MoveStatus,
} from '@jarvos/schema';
import {
  decode,
  estimateMinutes,
  progressOf,
  shareOut,
  unread,
  withGaps,
  type MoveFile,
} from './move-files.js';

const secret = () => randomBytes(32).toString('base64url');
const digest = (key: string) => createHash('sha256').update(key).digest('hex');
const valid = (key: string, hash: string) =>
  hash.length === 64 && timingSafeEqual(Buffer.from(digest(key)), Buffer.from(hash));
/**
 * Was der Projekt-Server über die Leitung schickt: Eine Anfrage beginnt mit Aktion und
 * Zugang, ihr Inhalt folgt in Binärstücken mit der Nummer vorweg, dann kommt das Ende.
 */
const envelope = z.union([
  z.object({
    id: z.number().int(),
    action: z.enum(['login', 'upload', 'finish']),
    auth: z.string(),
  }),
  z.object({ id: z.number().int(), end: z.literal(true), complete: z.boolean() }),
]);
type Action = 'login' | 'upload' | 'finish';
const upload = z
  .object({
    name: z
      .string()
      .min(1)
      .max(240)
      .regex(/^[^\\:\p{Cc}]+$/u)
      .refine((name) =>
        name.split('/').every((part) => part.trim() !== '' && part !== '.' && part !== '..'),
      ),
    text: z.string().min(1).optional(),
    // Ein Ausdruck für das ganze Muster liefe bei großen Dateien über.
    base64: z
      .string()
      .min(1)
      .refine((value) => value.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(value))
      .optional(),
  })
  .strict()
  .refine((v) => (v.text === undefined) !== (v.base64 === undefined));
interface Session {
  key: string;
  password: string;
  token: string;
  expires: number;
  chats: boolean;
  state: 'waiting' | 'receiving' | 'sorting' | 'review' | 'failed' | 'done';
  /** Bis zu welchem Zeichen jeder Text gesichtet ist. */
  positions: Record<string, number>;
  /** Die gesammelten Vorschläge aller Helfer. */
  changes: MoveChange[];
  /** Was fürs Gedächtnis infrage kommt; der letzte Durchgang führt es zusammen. */
  facts: MoveFact[];
  /** Offene Punkte der einzelnen Durchgänge. */
  points: string[];
  open: string;
  progress: number;
  minutes: number;
  left: string[];
  gaps: string[];
  review: { id: string; changed: boolean };
  applied: number;
}

/**
 * Ein Durchgang eines Helfers durch die Dateien in `share`. Vorschläge landen direkt in
 * `changes`; `positions` und `facts` zählen nur, wenn er gelingt.
 */
export interface MoveRound {
  files: readonly MoveFile[];
  /** Die Dateien, für die dieser Helfer zuständig ist. */
  share: readonly MoveFile[];
  chats: boolean;
  positions: Record<string, number>;
  changes: MoveChange[];
  facts: MoveFact[];
  /** Offene Punkte aus früheren Durchgängen. */
  points: readonly string[];
  signal: AbortSignal;
  /** Meldet den Fortschritt, schon während der Durchgang läuft. */
  moved: () => void;
}

/** Der letzte Durchgang: Er macht aus den gesammelten Fakten das Gedächtnis. */
export type MoveMerge = Pick<MoveRound, 'facts' | 'points' | 'changes' | 'signal'>;

export interface MoveHandlers {
  /** Sichtet einen Teil der Dateien; gibt neue offene Punkte zurück oder `null` bei Fehlern. */
  sort: (round: MoveRound) => Promise<string | null>;
  /** Führt die Ergebnisse zusammen; gibt alle offenen Punkte zurück oder `null` bei Fehlern. */
  merge: (merge: MoveMerge) => Promise<string | null>;
  /** Legt die Originale ab, sobald etwas übernommen wird. */
  keep: (files: ReadonlyMap<string, Uint8Array>) => Promise<void>;
  /**
   * Übernimmt einen Vorschlag. Weicht der heutige Stand von dem ab, auf dem er beruht, kommt
   * er mit dem heutigen Stand zurück und wartet auf eine neue Prüfung.
   */
  apply: (change: MoveChange, files: ReadonlyMap<string, Uint8Array>) => Promise<MoveChange | null>;
}

/** Nach so vielen Durchgängen endet ein Anteil, auch wenn noch Text übrig ist. */
const MAX_ROUNDS = 30;
const MAX_FILES = 512;
/** So viele Helfer sichten gleichzeitig. */
const HELPERS = 2;
/**
 * So viel Speicher muss für den zweiten Helfer frei sein. Gemessen braucht einer rund
 * 150 MiB; der Rest ist Luft für den Chat nebenher und die übertragenen Texte.
 */
const HELPER_MEMORY = 1024 * 1024 * 1024;

function blank(): Session {
  return {
    key: secret(),
    password: secret(),
    token: '',
    expires: Date.now() + 86400000,
    state: 'waiting',
    chats: true,
    positions: {},
    changes: [],
    facts: [],
    points: [],
    open: '',
    progress: 0,
    minutes: 0,
    left: [],
    gaps: [],
    review: { id: '', changed: false },
    applied: 0,
  };
}

function active(s: Session) {
  return s.state === 'waiting' || s.state === 'receiving';
}

/**
 * Ein laufender Import in zwei Schritten: erst die Übergabe, bei der der lokale Core das
 * Einmalpasswort prüft und die Dateien so ablegt, wie sie kommen, dann das Einsortieren in
 * Durchgängen bis zur Prüfung durch die Person.
 */
export class Moves {
  readonly db: DatabaseSync;
  session: Session | undefined;
  private socket: WebSocket | undefined;
  readonly timer: NodeJS.Timeout;
  readonly origin: string;
  private sorting: AbortController | undefined;
  private applying = false;
  constructor(
    file: string,
    server: string,
    private readonly handlers: MoveHandlers,
  ) {
    this.origin = '';
    if (server) {
      const url = new URL(server);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
        throw new Error('Der Projekt-Server braucht HTTPS');
      this.origin = url.origin;
    }
    this.db = new DatabaseSync(file);
    this.db.exec(
      'PRAGMA secure_delete=ON; DROP TABLE IF EXISTS session; CREATE TABLE IF NOT EXISTS move(id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT); CREATE TABLE IF NOT EXISTS items(move TEXT,name TEXT,data BLOB,PRIMARY KEY(move,name))',
    );
    const row = this.db.prepare('SELECT payload FROM move').get();
    if (row) {
      this.session = { ...blank(), ...(JSON.parse(String(row.payload)) as Partial<Session>) };
      if (this.session.state === 'sorting') {
        this.session.state = 'failed';
        this.save(this.session);
      }
    }
    // Ohne laufenden Import bleibt nichts Übertragenes liegen.
    const stale = this.db.prepare('DELETE FROM items WHERE move<>?');
    if (stale.run(this.session?.key ?? '').changes) this.db.exec('VACUUM');
    this.timer = setInterval(() => {
      this.tick();
    }, 5000);
    this.timer.unref();
    this.tick();
  }
  private save(s: Session) {
    this.db.prepare('INSERT OR REPLACE INTO move VALUES(1,?)').run(JSON.stringify(s));
    this.session = s;
  }
  private tick() {
    const s = this.session;
    if (!s || !active(s)) return;
    if (s.expires <= Date.now()) {
      this.cancel();
      return;
    }
    if (!this.origin || this.socket) return;
    const ws = new WebSocket(this.origin.replace(/^http/, 'ws') + '/moves/connect', {
      headers: { authorization: 'Bearer ' + s.key },
      handshakeTimeout: 10000,
      maxPayload: 1024 * 1024,
      perMessageDeflate: false,
    });
    this.socket = ws;
    ws.on('error', () => {
      ws.terminate();
    });
    ws.on('close', () => {
      if (this.socket === ws) this.socket = undefined;
    });
    const requests = new Map<number, { action: Action; parts: Buffer[] }>();
    ws.on('message', (raw, isBinary) => {
      const data = Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as Buffer);
      if (isBinary) {
        requests.get(data.readUInt32BE(0))?.parts.push(data.subarray(4));
        return;
      }
      try {
        const msg = envelope.parse(JSON.parse(data.toString()));
        const answer = (response: { status: number; token?: string }) => {
          ws.send(JSON.stringify({ id: msg.id, ...response }));
        };
        if ('action' in msg) {
          // Ohne gültigen Zugang wird der Inhalt gar nicht erst gesammelt.
          const refused = this.refuse(s, msg.action, msg.auth);
          if (refused) answer({ status: refused });
          else requests.set(msg.id, { action: msg.action, parts: [] });
          return;
        }
        const request = requests.get(msg.id);
        if (!request) return;
        requests.delete(msg.id);
        if (!msg.complete) return;
        answer(this.handle(s, request.action, Buffer.concat(request.parts)));
        if (!active(s)) ws.close();
      } catch {
        ws.terminate();
      }
    });
  }
  /** Der Status, mit dem eine Anfrage abgelehnt wird, oder `null`. */
  private refuse(s: Session, action: Action, auth: string): number | null {
    if (this.session !== s || !active(s) || s.expires <= Date.now()) return 410;
    const allowed =
      action === 'login' ? s.password && valid(auth, digest(s.password)) : valid(auth, s.token);
    return allowed ? null : 401;
  }
  private handle(s: Session, action: Action, body: Buffer): { status: number; token?: string } {
    // Seit dem Beginn der Anfrage kann der Zugang geschlossen oder das Passwort verbraucht sein.
    if (this.session !== s || !active(s)) return { status: 410 };
    if (action === 'login') {
      if (!s.password) return { status: 401 };
      const token = secret();
      s.password = '';
      s.token = digest(token);
      s.state = 'receiving';
      this.save(s);
      return { status: 200, token };
    }
    const info = this.status();
    if (action === 'finish') {
      if (!info.files.length) return { status: 409 };
      this.begin(s);
      return { status: 202 };
    }
    let json: unknown;
    try {
      json = JSON.parse(body.toString());
    } catch {
      return { status: 400 };
    }
    const parsed = upload.safeParse(json);
    if (!parsed.success) return { status: 400 };
    const { name, text, base64 } = parsed.data;
    const bytes = text !== undefined ? Buffer.from(text) : Buffer.from(base64 ?? '', 'base64');
    const old = this.db.prepare('SELECT data FROM items WHERE move=? AND name=?').get(s.key, name);
    if (old) return { status: Buffer.from(old.data as Uint8Array).equals(bytes) ? 200 : 409 };
    if (
      bytes.length > MOVE_FILE_LIMIT ||
      info.bytes + bytes.length > MOVE_TOTAL_LIMIT ||
      info.files.length >= MAX_FILES
    )
      return { status: 413 };
    this.db.prepare('INSERT INTO items(move,name,data) VALUES(?,?,?)').run(s.key, name, bytes);
    return { status: 201 };
  }
  status(): MoveStatus {
    const s = this.session;
    if (!s)
      return { state: this.origin ? 'idle' : 'unavailable', online: false, files: [], bytes: 0 };
    const items = this.db
      .prepare('SELECT name,length(data) AS size FROM items WHERE move=? ORDER BY rowid')
      .all(s.key);
    const online = this.socket?.readyState === WebSocket.OPEN;
    return {
      state: s.state,
      chats: s.chats,
      ...(s.state === 'sorting' || s.state === 'failed'
        ? { progress: s.progress, minutes: s.minutes }
        : {}),
      ...(s.state === 'review' ? { review: { ...s.review, changes: s.changes } } : {}),
      ...(s.state === 'review' || s.state === 'done'
        ? { left: s.left, gaps: s.gaps, open: s.open, applied: s.applied }
        : {}),
      online,
      files: items.map((x) => String(x.name)),
      bytes: items.reduce((n, x) => n + Number(x.size), 0),
      ...(active(s) ? { expires: new Date(s.expires).toISOString() } : {}),
      ...(online && s.password
        ? { url: this.origin + '/moves/' + digest(s.key), password: s.password }
        : {}),
    };
  }
  open(chats = true) {
    const old = this.session;
    if (!this.origin || (old && old.state !== 'done')) return this.status();
    this.save({ ...blank(), chats });
    this.tick();
    return this.status();
  }
  cancel() {
    const s = this.session;
    if (s && !this.applying) {
      this.session = undefined;
      this.sorting?.abort();
      this.socket?.terminate();
      this.socket = undefined;
      this.db.exec('DELETE FROM move; DELETE FROM items; VACUUM');
    }
    return this.status();
  }
  finish() {
    const s = this.session;
    if (
      s &&
      (s.state === 'failed' || (active(s) && s.expires > Date.now())) &&
      this.status().files.length
    ) {
      this.socket?.close();
      this.begin(s);
    }
    return this.status();
  }
  /** Übernimmt die Vorschläge mit den Nummern in `accept`; die übrigen sind verworfen. */
  async review(id: string, accept: readonly number[]) {
    const s = this.session;
    if (s?.state !== 'review' || s.review.id !== id || this.applying)
      throw new Error('Vorschau nicht mehr aktuell');
    this.applying = true;
    const open = s.changes.filter((_, index) => accept.includes(index));
    const changed: MoveChange[] = [];
    try {
      const files = this.originals(s);
      if (open.length) await this.handlers.keep(files);
      while (open[0]) {
        const again = await this.handlers.apply(open[0], files);
        if (again) changed.push(again);
        else s.applied++;
        open.shift();
      }
    } finally {
      // Was nicht übernommen werden konnte, bleibt zur Prüfung stehen.
      this.applying = false;
      s.changes = [...changed, ...open];
      s.review = { id: secret(), changed: changed.length > 0 };
      if (!s.changes.length) {
        s.state = 'done';
        this.db.exec('DELETE FROM items; VACUUM');
      }
      this.save(s);
    }
    return this.status();
  }
  private originals(s: Session): Map<string, Uint8Array> {
    const rows = this.db.prepare('SELECT name,data FROM items WHERE move=? ORDER BY rowid');
    return new Map(rows.all(s.key).map((row) => [String(row.name), row.data as Uint8Array]));
  }
  private texts(s: Session): MoveFile[] {
    const rows = this.db.prepare('SELECT name,data FROM items WHERE move=? ORDER BY rowid');
    return Array.from(rows.iterate(s.key), (row) => {
      const data = row.data as Uint8Array;
      return { name: String(row.name), size: data.length, text: decode(data) };
    });
  }
  private begin(s: Session) {
    s.password = '';
    s.token = '';
    s.state = 'sorting';
    this.save(s);
    const sorting = new AbortController();
    this.sorting = sorting;
    void this.process(s, sorting.signal).catch((error: unknown) => {
      if (this.session !== s) return;
      console.error('Einsortieren fehlgeschlagen', error);
      s.state = 'failed';
      this.save(s);
    });
  }
  private async process(s: Session, signal: AbortSignal) {
    const files = this.texts(s);
    const free = process.availableMemory() > HELPER_MEMORY;
    const shares = shareOut(unread(files, s.positions), free ? HELPERS : 1);
    /** Der Stand samt laufender Durchgänge; jede Datei gehört nur zu einem Anteil. */
    const live = { ...s.positions };
    const moved = () => {
      s.progress = progressOf(files, live);
    };
    moved();
    s.minutes = estimateMinutes(shares);
    const started = Date.now();

    const work = async (): Promise<boolean> => {
      for (let share = shares.shift(); share; share = shares.shift()) {
        if (await this.sift(s, { files, share, live, moved, signal })) continue;
        shares.push(share);
        return false;
      }
      return true;
    };
    const done = await Promise.all(Array.from({ length: shares.length }, work));
    // Kommt nur einer durch, etwa weil der Anbieter bremst, macht er allein zu Ende.
    let ok = done.every(Boolean) || (done.some(Boolean) && (await work()));
    if (this.session !== s) return;
    if (ok) {
      const { facts, points, changes } = s;
      const open =
        facts.length || points.length > 1
          ? await this.handlers.merge({ facts, points, changes, signal })
          : (points[0] ?? '');
      if (this.session !== s) return;
      ok = open !== null;
      s.open = open ?? '';
    }
    if (!ok) {
      s.state = 'failed';
      this.save(s);
      return;
    }
    const minutes = Math.round((Date.now() - started) / 60_000);
    console.log(`Import gesichtet in ${String(minutes)} Min., geschätzt ${String(s.minutes)} Min.`);
    s.left = unread(files, s.positions).map(({ name }) => name);
    s.gaps = withGaps(files);
    s.state = 'review';
    s.review = { id: secret(), changed: false };
    this.save(s);
  }
  /** Sichtet einen Anteil in Durchgängen, bis nichts mehr übrig ist; `false`, wenn einer scheitert. */
  private async sift(
    s: Session,
    {
      live,
      ...round
    }: Pick<MoveRound, 'files' | 'share' | 'signal' | 'moved'> & { live: Record<string, number> },
  ): Promise<boolean> {
    const { share, moved } = round;
    for (let count = 0; count < MAX_ROUNDS && unread(share, s.positions).length; count++) {
      const facts: MoveFact[] = [];
      const { chats, changes, points } = s;
      const open = await this.handlers.sort({
        ...round,
        chats,
        changes,
        facts,
        points,
        positions: live,
      });
      if (this.session !== s) return false;
      const before = progressOf(share, s.positions);
      for (const { name } of share) {
        if (open === null) live[name] = s.positions[name] ?? 0;
        else s.positions[name] = live[name] ?? 0;
      }
      moved();
      if (open === null) return false;
      s.facts.push(...facts);
      if (open) s.points.push(open);
      this.save(s);
      // Kommt der Helfer nicht weiter, entscheidet die Person mit dem, was da ist.
      if (progressOf(share, s.positions) <= before) break;
    }
    return true;
  }
  close() {
    clearInterval(this.timer);
    this.session = undefined;
    this.sorting?.abort();
    this.socket?.terminate();
    this.db.close();
  }
}

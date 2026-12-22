import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { z } from 'zod';
import { MOVE_FILE_LIMIT, type MoveChange, type MoveStatus } from '@jarvos/schema';

const secret = () => randomBytes(32).toString('base64url');
const digest = (key: string) => createHash('sha256').update(key).digest('hex');
const valid = (key: string, hash: string) =>
  hash.length === 64 && timingSafeEqual(Buffer.from(digest(key)), Buffer.from(hash));
const envelope = z.object({
  id: z.string(),
  action: z.enum(['login', 'upload', 'finish']),
  auth: z.string(),
  body: z.unknown(),
});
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
    base64: z.base64().min(1).optional(),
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
  /** Die gesammelten Vorschläge aller bisherigen Durchgänge. */
  changes: MoveChange[];
  open: string;
  progress: number;
  left: string[];
  review: { id: string; changed: boolean };
  applied: number;
}

/** Eine übertragene Datei; `text` fehlt bei Dateien, die kein Text sind. */
export interface MoveFile {
  name: string;
  size: number;
  text: string | null;
}

/**
 * Ein Durchgang des Helfers. Er ergänzt `changes` und `positions`; gelingt der Durchgang
 * nicht, zählt beides nicht und er lässt sich wiederholen.
 */
export interface MoveRound {
  files: readonly MoveFile[];
  chats: boolean;
  positions: Record<string, number>;
  changes: MoveChange[];
  /** Offene Punkte aus früheren Durchgängen. */
  open: string;
  signal: AbortSignal;
  /** Meldet den Fortschritt, schon während der Durchgang läuft. */
  moved: () => void;
}

export interface MoveHandlers {
  /** Sichtet einen Teil der Dateien; gibt offene Punkte zurück oder `null` bei Fehlern. */
  sort: (round: MoveRound) => Promise<string | null>;
  /** Legt die Originale ab, sobald etwas übernommen wird. */
  keep: (files: ReadonlyMap<string, Uint8Array>) => Promise<void>;
  /**
   * Übernimmt einen Vorschlag. Weicht der heutige Stand von dem ab, auf dem er beruht, kommt
   * er mit dem heutigen Stand zurück und wartet auf eine neue Prüfung.
   */
  apply: (change: MoveChange, files: ReadonlyMap<string, Uint8Array>) => Promise<MoveChange | null>;
}

/** Nach so vielen Durchgängen geht es zur Prüfung, auch wenn noch Text übrig ist. */
const MAX_ROUNDS = 30;

function decode(data: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

/** Anteil der gesichteten Zeichen, 0 bis 1. */
function progressOf(files: readonly MoveFile[], positions: Record<string, number>): number {
  let total = 0;
  let seen = 0;
  for (const { name, text } of files) {
    total += text?.length ?? 0;
    seen += Math.min(positions[name] ?? 0, text?.length ?? 0);
  }
  return total ? seen / total : 1;
}

/** Die Texte, die noch nicht bis zum Ende gesichtet sind. */
export function unread(files: readonly MoveFile[], positions: Record<string, number>): MoveFile[] {
  return files.filter(({ name, text }) => text && (positions[name] ?? 0) < text.length);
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
        throw new Error('Der Projektserver braucht HTTPS');
      this.origin = url.origin;
    }
    this.db = new DatabaseSync(file);
    this.db.exec(
      'PRAGMA secure_delete=ON; DROP TABLE IF EXISTS session; CREATE TABLE IF NOT EXISTS move(id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT); CREATE TABLE IF NOT EXISTS items(move TEXT,name TEXT,data BLOB,PRIMARY KEY(move,name))',
    );
    const row = this.db.prepare('SELECT payload FROM move').get();
    if (row) {
      this.session = JSON.parse(String(row.payload)) as Session;
      if (this.session.state === 'sorting') {
        this.session.state = 'failed';
        this.save(this.session);
      }
    }
    // Ohne laufenden Import bleibt nichts Übertragenes liegen.
    this.db.prepare('DELETE FROM items WHERE move<>?').run(this.session?.key ?? '');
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
      maxPayload: 4 * 1024 * 1024,
      perMessageDeflate: false,
    });
    this.socket = ws;
    ws.on('error', () => {
      ws.terminate();
    });
    ws.on('close', () => {
      if (this.socket === ws) this.socket = undefined;
    });
    ws.on('message', (raw) => {
      try {
        const msg = envelope.parse(
          JSON.parse(
            (Array.isArray(raw)
              ? Buffer.concat(raw)
              : Buffer.isBuffer(raw)
                ? raw
                : Buffer.from(raw)
            ).toString(),
          ),
        );
        const response = this.handle(s, msg);
        ws.send(JSON.stringify({ id: msg.id, ...response }));
        if (!active(s)) ws.close();
      } catch {
        ws.terminate();
      }
    });
  }
  private handle(s: Session, msg: z.infer<typeof envelope>) {
    if (this.session !== s || !active(s) || s.expires <= Date.now()) return { status: 410 };
    if (msg.action === 'login') {
      if (!s.password || !valid(msg.auth, digest(s.password))) return { status: 401 };
      const token = secret();
      s.password = '';
      s.token = digest(token);
      s.state = 'receiving';
      this.save(s);
      return { status: 200, token };
    }
    if (!valid(msg.auth, s.token)) return { status: 401 };
    if (msg.action === 'finish') {
      if (!this.status().files.length) return { status: 409 };
      this.begin(s);
      return { status: 202 };
    }
    const parsed = upload.safeParse(msg.body);
    if (!parsed.success) return { status: 400 };
    const { name, text, base64 } = parsed.data;
    const bytes = text !== undefined ? Buffer.from(text) : Buffer.from(base64 ?? '', 'base64');
    const old = this.db.prepare('SELECT data FROM items WHERE move=? AND name=?').get(s.key, name);
    if (old) return { status: Buffer.from(old.data as Uint8Array).equals(bytes) ? 200 : 409 };
    const info = this.status();
    if (
      bytes.length > MOVE_FILE_LIMIT ||
      info.bytes + bytes.length > 32 * 1024 * 1024 ||
      info.files.length >= 512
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
      ...(s.state === 'sorting' ? { progress: s.progress } : {}),
      ...(s.state === 'review' ? { review: { ...s.review, changes: s.changes } } : {}),
      ...(s.state === 'review' || s.state === 'done'
        ? { left: s.left, open: s.open, applied: s.applied }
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
    this.save({
      key: secret(),
      password: secret(),
      token: '',
      expires: Date.now() + 86400000,
      state: 'waiting',
      chats,
      positions: {},
      changes: [],
      open: '',
      progress: 0,
      left: [],
      review: { id: '', changed: false },
      applied: 0,
    });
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
      this.db.exec('DELETE FROM move; DELETE FROM items');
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
        this.db.exec('DELETE FROM items');
      }
      this.save(s);
    }
    return this.status();
  }
  private originals(s: Session): Map<string, Uint8Array> {
    const rows = this.db.prepare('SELECT name,data FROM items WHERE move=? ORDER BY rowid');
    return new Map(rows.all(s.key).map((row) => [String(row.name), row.data as Uint8Array]));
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
    const files: MoveFile[] = [...this.originals(s)].map(([name, data]) => ({
      name,
      size: data.length,
      text: decode(data),
    }));
    s.progress = progressOf(files, s.positions);
    for (let count = 0; count < MAX_ROUNDS; count++) {
      const positions = { ...s.positions };
      const changes = structuredClone(s.changes);
      const open = await this.handlers.sort({
        files,
        chats: s.chats,
        positions,
        changes,
        open: s.open,
        signal,
        moved: () => {
          s.progress = progressOf(files, positions);
        },
      });
      if (this.session !== s) return;
      if (open === null) {
        s.state = 'failed';
        this.save(s);
        return;
      }
      const before = progressOf(files, s.positions);
      Object.assign(s, { positions, changes, open, progress: progressOf(files, positions) });
      this.save(s);
      // Kommt der Helfer nicht weiter, entscheidet die Person mit dem, was da ist.
      if (s.progress <= before || !unread(files, positions).length) break;
    }
    s.left = unread(files, s.positions).map(({ name }) => name);
    s.state = 'review';
    s.review = { id: secret(), changed: false };
    this.save(s);
  }
  close() {
    clearInterval(this.timer);
    this.session = undefined;
    this.sorting?.abort();
    this.socket?.terminate();
    this.db.close();
  }
}

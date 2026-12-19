import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { z } from 'zod';
import type { MoveChange, MoveStatus } from '@jarvos/schema';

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
  owner: string;
  key: string;
  password: string;
  token: string;
  expires: number;
  chats?: boolean;
  preview?: NonNullable<MoveStatus['preview']>;
  progress?: NonNullable<MoveStatus['progress']>;
  state: 'review' | 'waiting' | 'receiving' | 'sorting' | 'failed' | 'done';
  cursor: number;
}
interface Item {
  name: string;
  data: Uint8Array;
}
type Sort = (
  person: string,
  text: string,
  chats: boolean,
  changes: MoveChange[],
) => Promise<boolean>;
type Apply = (owner: string, change: MoveChange, id: string) => void;
function active(s: Session) {
  return s.state === 'waiting' || s.state === 'receiving';
}

/** Der lokale Core prüft die Einmalpasswörter und ordnet sie Konten zu. Originaldateien bleiben als inaktive Daten im privaten Importarchiv. */
export class Moves {
  readonly db: DatabaseSync;
  readonly sessions = new Map<string, Session>();
  readonly sockets = new Map<string, WebSocket>();
  readonly timer: NodeJS.Timeout;
  readonly origin: string;
  readonly sort: Sort;
  constructor(
    file: string,
    server: string,
    sort: Sort,
    private readonly apply?: Apply,
  ) {
    this.sort = sort;
    this.origin = '';
    if (server) {
      const url = new URL(server);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
        throw new Error('Der Umzugsserver braucht HTTPS');
      this.origin = url.origin;
    }
    this.db = new DatabaseSync(file);
    this.db.exec(
      'PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS sessions(owner TEXT PRIMARY KEY, payload TEXT); CREATE TABLE IF NOT EXISTS items(move TEXT,name TEXT,data BLOB,owner TEXT,PRIMARY KEY(move,name))',
    );
    for (const row of this.db.prepare('SELECT payload FROM sessions').all()) {
      const s = JSON.parse(String(row.payload)) as Session;
      this.sessions.set(s.owner, s);
      if (s.state === 'sorting') {
        s.state = 'failed';
        this.save(s);
      }
    }
    this.timer = setInterval(() => {
      this.tick();
    }, 5000);
    this.timer.unref();
    this.tick();
  }
  private save(s: Session) {
    this.db.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?)').run(s.owner, JSON.stringify(s));
    this.sessions.set(s.owner, s);
  }
  private tick() {
    for (const s of this.sessions.values()) {
      if (!active(s)) continue;
      if (s.expires <= Date.now()) {
        this.cancel(s.owner);
        continue;
      }
      if (!this.origin || this.sockets.has(s.owner)) continue;
      const ws = new WebSocket(this.origin.replace(/^http/, 'ws') + '/moves/connect', {
        headers: { authorization: 'Bearer ' + s.key },
        handshakeTimeout: 10000,
        maxPayload: 4 * 1024 * 1024,
        perMessageDeflate: false,
      });
      this.sockets.set(s.owner, ws);
      ws.on('error', () => {
        ws.terminate();
      });
      ws.on('close', () => {
        if (this.sockets.get(s.owner) === ws) this.sockets.delete(s.owner);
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
  }
  private handle(s: Session, msg: z.infer<typeof envelope>) {
    if (this.sessions.get(s.owner) !== s || !active(s) || s.expires <= Date.now())
      return { status: 410 };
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
      if (!this.status(s.owner).files.length) return { status: 409 };
      this.begin(s);
      return { status: 202 };
    }
    const parsed = upload.safeParse(msg.body);
    if (!parsed.success) return { status: 400 };
    const { name, text, base64 } = parsed.data;
    const bytes = text !== undefined ? Buffer.from(text) : Buffer.from(base64 ?? '', 'base64');
    const old = this.db.prepare('SELECT data FROM items WHERE move=? AND name=?').get(s.key, name);
    if (old) return { status: Buffer.from(old.data as Uint8Array).equals(bytes) ? 200 : 409 };
    const info = this.status(s.owner);
    if (
      bytes.length > 2 * 1024 * 1024 ||
      info.bytes + bytes.length > 32 * 1024 * 1024 ||
      info.files.length >= 512
    )
      return { status: 413 };
    this.db.prepare('INSERT INTO items VALUES(?,?,?,?)').run(s.key, name, bytes, s.owner);
    return { status: 201 };
  }
  status(owner: string): MoveStatus {
    const s = this.sessions.get(owner);
    if (!s)
      return { state: this.origin ? 'idle' : 'unavailable', online: false, files: [], bytes: 0 };
    const items = this.db
      .prepare('SELECT name,length(data) AS size FROM items WHERE move=? ORDER BY rowid')
      .all(s.key);
    const online = this.sockets.get(owner)?.readyState === WebSocket.OPEN;
    return {
      state: s.state,
      chats: s.chats ?? true,
      ...(s.preview ? { preview: s.preview } : {}),
      ...(s.progress ? { progress: s.progress } : {}),
      online,
      files: items.map((x) => String(x.name)),
      bytes: items.reduce((n, x) => n + Number(x.size), 0),
      ...(active(s) ? { expires: new Date(s.expires).toISOString() } : {}),
      ...(online && s.password
        ? { url: this.origin + '/moves/' + digest(s.key), password: s.password }
        : {}),
    };
  }
  open(owner: string, chats = true) {
    const old = this.sessions.get(owner);
    if (!this.origin || (old && old.state !== 'done')) return this.status(owner);
    this.save({
      owner,
      key: secret(),
      password: secret(),
      token: '',
      expires: Date.now() + 86400000,
      state: 'waiting',
      chats,
      cursor: 0,
    });
    this.tick();
    return this.status(owner);
  }
  forget(owner: string) {
    this.sessions.delete(owner);
    this.sockets.get(owner)?.terminate();
    this.sockets.delete(owner);
    this.db.prepare('DELETE FROM sessions WHERE owner=?').run(owner);
    this.db.prepare('DELETE FROM items WHERE owner=?').run(owner);
  }
  cancel(owner: string) {
    const s = this.sessions.get(owner);
    if (s && s.state !== 'sorting') {
      this.sessions.delete(owner);
      this.sockets.get(owner)?.terminate();
      this.sockets.delete(owner);
      this.db.prepare('DELETE FROM sessions WHERE owner=?').run(owner);
      if (s.state !== 'done') this.db.prepare('DELETE FROM items WHERE move=?').run(s.key);
    }
    return this.status(owner);
  }
  finish(owner: string) {
    const s = this.sessions.get(owner);
    if (
      s &&
      (s.state === 'failed' || (active(s) && s.expires > Date.now())) &&
      this.status(owner).files.length
    ) {
      this.sockets.get(owner)?.close();
      this.begin(s);
    }
    return this.status(owner);
  }
  review(owner: string, id: string, accept: boolean) {
    const s = this.sessions.get(owner);
    if (!s || s.state !== 'review' || s.preview?.id !== id || !s.progress || !this.apply)
      throw new Error('Vorschau nicht mehr aktuell');
    while (s.preview.changes.length) {
      const change = s.preview.changes[0];
      if (!change) break;
      if (accept) {
        this.apply(owner, change, id + '-' + String(s.preview.changes.length));
        s.progress.applied++;
      } else s.progress.skipped++;
      s.preview.changes.shift();
      this.save(s);
    }
    delete s.preview;
    s.cursor++;
    s.progress.completed = s.cursor;
    this.begin(s);
    return this.status(owner);
  }
  private begin(s: Session) {
    s.password = '';
    s.token = '';
    s.state = 'sorting';
    this.save(s);
    void this.process(s).catch(() => {
      if (this.sessions.get(s.owner) === s) {
        s.state = 'failed';
        this.save(s);
      }
    });
  }
  private async process(s: Session) {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const batches: string[] = [];
    const archived: string[] = [];
    let batch = '';
    for (const row of this.db
      .prepare('SELECT name,data FROM items WHERE move=? ORDER BY rowid')
      .iterate(s.key)) {
      const { name, data } = row as unknown as Item;
      let text: string;
      try {
        text = decoder.decode(data);
        if (text.includes('\0')) throw new Error();
      } catch {
        archived.push(name);
        continue;
      }
      for (let i = 0; i < text.length || i === 0; i += 40000) {
        const part =
          JSON.stringify({ file: name, offset: i, text: text.slice(i, i + 40000) }) + '\n';
        if (batch && batch.length + part.length > 60000) {
          batches.push(batch);
          batch = '';
        }
        batch += part;
      }
    }
    if (batch) batches.push(batch);
    s.progress ??= { total: batches.length, completed: s.cursor, archived, applied: 0, skipped: 0 };
    this.save(s);
    while (s.cursor < batches.length) {
      const changes: MoveChange[] = [];
      const ok = await this.sort(s.owner, batches[s.cursor] ?? '', s.chats ?? true, changes);
      if (this.sessions.get(s.owner) !== s) return;
      if (!ok) {
        s.state = 'failed';
        this.save(s);
        return;
      }
      if (changes.length) {
        s.state = 'review';
        s.preview = { id: secret(), changes };
        this.save(s);
        return;
      }
      s.cursor++;
      s.progress.completed = s.cursor;
      this.save(s);
    }
    s.state = 'done';
    this.save(s);
  }
  close() {
    clearInterval(this.timer);
    this.sessions.clear();
    for (const ws of this.sockets.values()) ws.terminate();
    this.db.close();
  }
}

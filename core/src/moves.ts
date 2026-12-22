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
type Sort = (text: string, chats: boolean, changes: MoveChange[]) => Promise<boolean>;
type Apply = (change: MoveChange, id: string) => void;
function active(s: Session) {
  return s.state === 'waiting' || s.state === 'receiving';
}

/** Ein laufender Umzug. Der lokale Core prüft das Einmalpasswort. Originaldateien bleiben als inaktive Daten im privaten Importarchiv. */
export class Moves {
  readonly db: DatabaseSync;
  session: Session | undefined;
  private socket: WebSocket | undefined;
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
      'PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS session(id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT); CREATE TABLE IF NOT EXISTS items(move TEXT,name TEXT,data BLOB,PRIMARY KEY(move,name))',
    );
    const row = this.db.prepare('SELECT payload FROM session').get();
    if (row) {
      this.session = JSON.parse(String(row.payload)) as Session;
      if (this.session.state === 'sorting') {
        this.session.state = 'failed';
        this.save(this.session);
      }
    }
    this.timer = setInterval(() => {
      this.tick();
    }, 5000);
    this.timer.unref();
    this.tick();
  }
  private save(s: Session) {
    this.db.prepare('INSERT OR REPLACE INTO session VALUES(1,?)').run(JSON.stringify(s));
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
      bytes.length > 2 * 1024 * 1024 ||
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
      cursor: 0,
    });
    this.tick();
    return this.status();
  }
  cancel() {
    const s = this.session;
    if (s && s.state !== 'sorting') {
      this.session = undefined;
      this.socket?.terminate();
      this.socket = undefined;
      this.db.exec('DELETE FROM session');
      if (s.state !== 'done') this.db.prepare('DELETE FROM items WHERE move=?').run(s.key);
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
  review(id: string, accept: boolean) {
    const s = this.session;
    if (!s || s.state !== 'review' || s.preview?.id !== id || !s.progress || !this.apply)
      throw new Error('Vorschau nicht mehr aktuell');
    while (s.preview.changes.length) {
      const change = s.preview.changes[0];
      if (!change) break;
      if (accept) {
        this.apply(change, id + '-' + String(s.preview.changes.length));
        s.progress.applied++;
      } else s.progress.skipped++;
      s.preview.changes.shift();
      this.save(s);
    }
    delete s.preview;
    s.cursor++;
    s.progress.completed = s.cursor;
    this.begin(s);
    return this.status();
  }
  private begin(s: Session) {
    s.password = '';
    s.token = '';
    s.state = 'sorting';
    this.save(s);
    void this.process(s).catch(() => {
      if (this.session === s) {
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
      const ok = await this.sort(batches[s.cursor] ?? '', s.chats ?? true, changes);
      if (this.session !== s) return;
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
    this.session = undefined;
    this.socket?.terminate();
    this.db.close();
  }
}
